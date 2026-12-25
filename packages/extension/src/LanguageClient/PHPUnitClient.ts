import {
    DidChangeLoadingNotification,
    DidChangeProjectNotification,
    DidChangeTestsNotification,
    type FilePattern,
    FindFilesRequest,
    ListFilesRequest,
    type LoadingParams,
    type ProjectParams,
    ReloadRequest,
    type TestsParams,
} from '@vscode-phpunit/language-server/protocol';
import {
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
    type FileEvent,
    LanguageClient,
    type Middleware,
    State,
    TransportKind,
} from 'vscode-languageclient/node';
import { TypingPause } from './TypingPause';

const toRelativePattern = ({ baseUri, pattern }: FilePattern) =>
    new RelativePattern(Uri.parse(baseUri), pattern);

export class PHPUnitClient implements Disposable {
    private readonly client: LanguageClient;
    private readonly typing = new TypingPause();
    private readonly stopped = new EventEmitter<void>();
    private readonly restarted = new EventEmitter<void>();
    private startRequested = false;

    constructor(serverModule: string) {
        this.client = new LanguageClient(
            'phpunit',
            'PHPUnit Language Server',
            { module: serverModule, transport: TransportKind.ipc },
            {
                documentSelector: [{ scheme: 'file', language: 'php' }],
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

    dispose(): void {
        this.typing.dispose();
        this.stop().catch(() => {});
    }

    private middleware(): Middleware {
        return {
            didChange: async ({ document }) =>
                this.typing.after(document, () => this.sendText(document)),
            didClose: (document, next) => {
                this.typing.cancel(document);
                return next(document);
            },
            workspace: { didChangeWatchedFile: (event) => this.sendFileEvent(event) },
        };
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
