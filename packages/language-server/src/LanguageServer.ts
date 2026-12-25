import { initTreeSitter } from '@vscode-phpunit/phpunit';
import {
    type Connection,
    FileChangeType,
    type FileEvent,
    type InitializeParams,
    type InitializeResult,
    TextDocumentSyncKind,
} from 'vscode-languageserver';
import { URI } from 'vscode-uri';
import { EditedDocuments } from './EditedDocuments';
import { Editor } from './Editor';
import { Projects } from './Projects';
import { DebugPortRequest, ListFilesRequest, ReloadRequest, RunRequest } from './protocol';

export class LanguageServer {
    private readonly documents = new EditedDocuments();
    private readonly editor: Editor;
    private readonly projects: Projects;

    constructor(private readonly connection: Connection) {
        this.editor = new Editor(connection);
        this.projects = new Projects(this.editor, this.documents);
    }

    start(): void {
        initTreeSitter().catch(() => {});
        this.connection.onInitialize((params) => this.initialize(params));
        this.connection.onInitialized(() => this.followFolders());
        this.connection.onShutdown(() => this.projects.closeAll());
        this.followDocuments();
        this.connection.onDidChangeWatchedFiles(({ changes }) => this.followFiles(changes));
        this.answerRequests();
        this.connection.listen();
    }

    private initialize({ workspaceFolders }: InitializeParams): InitializeResult {
        for (const { uri } of workspaceFolders ?? []) {
            this.projects.open(uri);
        }

        return {
            capabilities: {
                textDocumentSync: {
                    openClose: true,
                    change: TextDocumentSyncKind.Full,
                    save: true,
                },
                workspace: { workspaceFolders: { supported: true, changeNotifications: true } },
            },
            serverInfo: { name: 'phpunit-language-server' },
        };
    }

    private followFolders(): void {
        this.connection.workspace.onDidChangeWorkspaceFolders(({ added, removed }) => {
            for (const { uri } of removed) {
                this.projects.close(uri);
            }
            for (const { uri } of added) {
                this.projects.open(uri);
            }
        });
    }

    private followDocuments(): void {
        this.connection.onDidOpenTextDocument(({ textDocument: { uri, text } }) =>
            this.run(this.open(URI.parse(uri), text)),
        );
        this.connection.onDidChangeTextDocument(({ textDocument: { uri }, contentChanges }) => {
            const edited = URI.parse(uri);
            for (const { text } of contentChanges) {
                this.documents.edit(edited, text);
            }
            this.run(this.projects.containing(uri)?.edit(edited));
        });
        this.connection.onDidSaveTextDocument(({ textDocument: { uri } }) => {
            this.documents.forget(URI.parse(uri));
        });
        this.connection.onDidCloseTextDocument(({ textDocument: { uri } }) => {
            const closed = URI.parse(uri);
            if (this.documents.forget(closed)) {
                this.run(this.projects.containing(uri)?.edit(closed));
            }
        });
    }

    private async open(uri: URI, text: string): Promise<void> {
        const project = this.projects.containing(uri.toString());
        if (await this.documents.open(uri, text)) {
            await project?.edit(uri);
            return;
        }
        await project?.list([uri]);
    }

    private followFiles(events: FileEvent[]): void {
        for (const { uri, type } of events) {
            const file = URI.parse(uri);
            const deleted = type === FileChangeType.Deleted;
            if (deleted) {
                this.documents.forget(file);
            }
            for (const project of this.projects) {
                this.run(deleted ? project.delete(file) : project.save(file));
            }
        }
    }

    private answerRequests(): void {
        this.connection.onRequest(ListFilesRequest, async ({ folder, uris }) => {
            await this.projects.open(folder).list(uris.map((uri) => URI.parse(uri)));

            return null;
        });
        this.connection.onRequest(ReloadRequest, async ({ folder }) => {
            await this.projects.open(folder).reload();

            return null;
        });
        this.connection.onRequest(DebugPortRequest, async ({ folder, launch }) => ({
            port: await this.projects.open(folder).debugPort(launch),
        }));
        this.connection.onRequest(RunRequest, (params, cancellation) =>
            this.projects.open(params.folder).run(params, cancellation),
        );
    }

    private run(task: Promise<void> | undefined): void {
        task?.catch((error) => this.editor.logError(error));
    }
}
