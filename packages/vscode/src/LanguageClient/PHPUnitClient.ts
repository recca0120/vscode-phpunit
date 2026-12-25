import { randomUUID } from 'node:crypto';
import {
    type AddedTestParams,
    DebugPortRequest,
    DidAddTestNotification,
    DidChangeLoadingNotification,
    DidChangeProjectNotification,
    DidChangeTestsNotification,
    DidReportRunNotification,
    type FilePattern,
    FindFilesRequest,
    ListFilesRequest,
    type LoadingParams,
    type ProjectParams,
    ReloadRequest,
    type RunEvent,
    type RunParams,
    RunRequest,
    type RunResult,
    type TestsParams,
} from 'phpunit-language-server/protocol';
import {
    type CancellationToken,
    type Disposable,
    EventEmitter,
    RelativePattern,
    type TextDocument,
    Uri,
    workspace,
} from 'vscode';
import {
    DidChangeTextDocumentNotification,
    DidChangeWatchedFilesNotification,
    ErrorAction,
    ErrorCodes,
    type ErrorHandler,
    type FileEvent,
    LanguageClient,
    type Middleware,
    ResponseError,
    State,
    TransportKind,
} from 'vscode-languageclient/node';
import { leaveUnsetBinaryOut } from './leaveUnsetBinaryOut';
import { TypingPause } from './TypingPause';

const toRelativePattern = ({ baseUri, pattern }: FilePattern) =>
    new RelativePattern(Uri.parse(baseUri), pattern);

export class ServerStoppedError extends Error {}

export class PHPUnitClient implements Disposable {
    private readonly client: LanguageClient;
    private readonly typing = new TypingPause();
    private readonly stopped = new EventEmitter<void>();
    private readonly restarted = new EventEmitter<void>();
    private readonly runs = new Map<string, (event: RunEvent) => void>();
    private startRequested = false;

    constructor(serverModule: string) {
        this.client = new LanguageClient(
            'phpunit',
            'PHPUnit Language Server',
            {
                module: serverModule,
                transport: TransportKind.ipc,
                options: { cwd: process.cwd() },
            },
            {
                documentSelector: [{ scheme: 'file', language: 'php' }],
                errorHandler: this.errorHandler(),
                middleware: this.middleware(),
            },
        );
        this.client.onRequest(FindFilesRequest, async ({ include, exclude }) => {
            const files = await workspace.findFiles(
                toRelativePattern(include),
                toRelativePattern(exclude),
            );

            return files.map((file) => file.toString());
        });
        this.client.onNotification(DidReportRunNotification, ({ run, reported }) =>
            this.runs.get(run)?.(reported),
        );
        this.client.onDidChangeState(({ newState }) => this.followState(newState));
    }

    get serverName(): string | undefined {
        return this.client.initializeResult?.serverInfo?.name;
    }

    onDidChangeProject(listener: (project: ProjectParams) => void): Disposable {
        return this.client.onNotification(DidChangeProjectNotification, listener);
    }

    onDidChangeTests(listener: (tests: TestsParams) => void): Disposable {
        return this.client.onNotification(DidChangeTestsNotification, listener);
    }

    onDidAddTest(listener: (added: AddedTestParams) => void): Disposable {
        return this.client.onNotification(DidAddTestNotification, listener);
    }

    onDidChangeLoading(listener: (loading: LoadingParams) => void): Disposable {
        return this.client.onNotification(DidChangeLoadingNotification, listener);
    }

    onDidStop(listener: () => void): Disposable {
        return this.stopped.event(listener);
    }

    onDidRestart(listener: () => void): Disposable {
        return this.restarted.event(listener);
    }

    isRunning(): boolean {
        return this.client.isRunning();
    }

    start(): Promise<void> {
        if (this.client.needsStart()) {
            this.startRequested = true;
        }

        return this.client.start();
    }

    async stop(): Promise<void> {
        if (this.client.needsStop()) {
            await this.client.stop();
        }
    }

    async listFiles(folder: Uri, files: Uri[]): Promise<void> {
        await this.client.sendRequest(ListFilesRequest, {
            folder: folder.toString(),
            uris: files.map((file) => file.toString()),
        });
    }

    async reload(folder: Uri): Promise<void> {
        await this.start();
        await this.client.sendRequest(ReloadRequest, { folder: folder.toString() });
    }

    async debugPort(folder: Uri, launch: RunParams['launch']): Promise<number | undefined> {
        await this.client.start();
        const { port } = await this.client.sendRequest(DebugPortRequest, {
            folder: folder.toString(),
            launch,
        });

        return port;
    }

    async run(
        folder: Uri,
        tests: Omit<RunParams, 'folder' | 'run'>,
        report: (event: RunEvent) => void,
        cancellation: CancellationToken,
    ): Promise<RunResult> {
        const run = randomUUID();
        this.runs.set(run, report);
        try {
            await this.client.start();

            return await this.client.sendRequest(
                RunRequest,
                { ...tests, folder: folder.toString(), run },
                cancellation,
            );
        } catch (error) {
            if (cancellation.isCancellationRequested) {
                return { coverage: [], notRunByOnly: [] };
            }
            throw this.stoppedDuring(error) ? new ServerStoppedError() : error;
        } finally {
            this.runs.delete(run);
        }
    }

    dispose(): void {
        this.typing.dispose();
        this.stop().catch(() => {});
    }

    private errorHandler(): ErrorHandler {
        let byDefault: ErrorHandler | undefined;

        return {
            error: () => ({ action: ErrorAction.Continue }),
            closed: () => {
                byDefault ??= this.client.createDefaultErrorHandler();

                return byDefault.closed();
            },
        };
    }

    private middleware(): Middleware {
        return {
            didChange: async ({ document }) =>
                this.typing.after(document, () => this.sendText(document)),
            didSave: (document, next) => {
                this.typing.cancel(document);
                return next(document);
            },
            didClose: (document, next) => {
                this.typing.cancel(document);
                return next(document);
            },
            workspace: {
                configuration: leaveUnsetBinaryOut,
                didChangeWatchedFile: (event) => this.sendFileEvent(event),
            },
        };
    }

    private stoppedDuring(error: unknown): boolean {
        return error instanceof ResponseError && error.code === ErrorCodes.PendingResponseRejected;
    }

    private followState(state: State): void {
        if (state === State.Stopped) {
            this.stopped.fire();
        }
        if (state !== State.Running) {
            return;
        }
        if (!this.startRequested) {
            this.restarted.fire();
        }
        this.startRequested = false;
    }

    private sendText(document: TextDocument): void {
        this.client
            .sendNotification(DidChangeTextDocumentNotification.type, {
                textDocument: { uri: document.uri.toString(), version: document.version },
                contentChanges: [{ text: document.getText() }],
            })
            .catch(() => {});
    }

    private sendFileEvent(event: FileEvent): Promise<void> {
        return this.client.sendNotification(DidChangeWatchedFilesNotification.type, {
            changes: [event],
        });
    }
}
