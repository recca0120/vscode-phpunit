import { inject, injectable } from 'inversify';
import {
    type Disposable,
    type Event,
    l10n,
    type TestController,
    type Uri,
    EventEmitter as VscodeEventEmitter,
    type WorkspaceFolder,
    type WorkspaceFoldersChangeEvent,
    window,
    workspace,
} from 'vscode';
import { PHPUnitClient } from './LanguageClient/PHPUnitClient';
import type { ChildContainerFactory } from './symbols';
import { TYPES } from './symbols';
import { WorkspaceFolderContext } from './WorkspaceFolderContext';

@injectable()
export class WorkspaceFolderManager {
    readonly onDidReload: Event<void>;
    private readonly reloaded = new VscodeEventEmitter<void>();
    private readonly folders = new Map<string, WorkspaceFolderContext>();
    private lastTask: Promise<void> = Promise.resolve();

    constructor(
        @inject(TYPES.ChildContainerFactory) private createChildContainer: ChildContainerFactory,
        @inject(TYPES.TestController) private ctrl: TestController,
        @inject(PHPUnitClient) private client: PHPUnitClient,
    ) {
        this.onDidReload = this.reloaded.event;
        client.onDidChangeProject((project) =>
            this.contextOf(project.folder)?.showProject(project),
        );
        client.onDidChangeTests((tests) => this.contextOf(tests.folder)?.showTests(tests));
        client.onDidAddTest(({ folder, parentId, test }) =>
            this.contextOf(folder)?.tree.addDataset(parentId, test),
        );
        client.onDidChangeLoading(({ folder, loading }) =>
            this.contextOf(folder)?.tree.markBusy(loading),
        );
        client.onDidStop(() => {
            for (const { tree } of this.contexts()) {
                tree.markBusy(false);
            }
        });
        client.onDidRestart(() => {
            this.reloadAll().catch(() => {});
        });
    }

    contexts(): WorkspaceFolderContext[] {
        return [...this.folders.values()];
    }

    contextOf(key: string): WorkspaceFolderContext | undefined {
        return this.folders.get(key);
    }

    contextAt(uri: Uri): WorkspaceFolderContext | undefined {
        const folder = workspace.getWorkspaceFolder(uri);

        return folder && this.contextOf(folder.uri.toString());
    }

    async initialize(): Promise<void> {
        for (const folder of workspace.workspaceFolders ?? []) {
            this.add(folder);
        }
        this.showFolders();
        for (const { continuousRunManager } of this.contexts()) {
            continuousRunManager.setupFileChangeListener();
        }
        await this.client.start();
        await this.listOpenDocuments();
    }

    async listFile(uri: Uri): Promise<void> {
        const folderContext = this.contextAt(uri);
        if (folderContext) {
            await this.client.listFiles(folderContext.folder.uri, [uri]);
        }
    }

    enqueue(task: () => Promise<void>): Promise<void> {
        const result = this.lastTask.then(task);
        this.lastTask = result.catch(() => {});

        return result;
    }

    async reload(): Promise<void> {
        await this.reloadTests(this.contexts());
        this.reloaded.fire();
    }

    reloadAll(): Promise<void> {
        return this.enqueue(() => this.reload());
    }

    registerFolderChangeListener(): Disposable {
        return workspace.onDidChangeWorkspaceFolders((event) => {
            this.enqueue(() => this.changeFolders(event)).catch((error) => {
                const message = error instanceof Error ? error.message : String(error);
                window.showErrorMessage(
                    l10n.t('PHPUnit: Failed to handle folder change: {0}', message),
                );
            });
        });
    }

    dispose(): void {
        for (const folderContext of this.contexts()) {
            folderContext.dispose();
        }
        this.folders.clear();
        this.ctrl.items.replace([]);
        this.reloaded.dispose();
    }

    [Symbol.iterator]() {
        return this.folders.values();
    }

    private async listOpenDocuments(): Promise<void> {
        const documents = workspace.textDocuments.map(({ uri }) => uri);
        await Promise.all(
            this.contexts().map((folderContext) =>
                this.client.listFiles(
                    folderContext.folder.uri,
                    documents.filter((uri) => this.contextAt(uri) === folderContext),
                ),
            ),
        );
    }

    private async changeFolders({ added, removed }: WorkspaceFoldersChangeEvent): Promise<void> {
        const wasMultiRoot = this.isMultiRoot();
        for (const folder of added) {
            this.add(folder);
        }
        for (const folder of removed) {
            this.remove(folder);
        }
        const addedContexts = added.flatMap(({ uri }) => this.contextOf(uri.toString()) ?? []);

        if (wasMultiRoot === this.isMultiRoot()) {
            for (const folderContext of addedContexts) {
                folderContext.attach(this.ctrl, wasMultiRoot);
            }
            await this.reloadTests(addedContexts);
        } else {
            this.showFolders();
            await this.reloadTests(this.contexts());
        }

        for (const { continuousRunManager } of addedContexts) {
            continuousRunManager.setupFileChangeListener();
        }
        this.reloaded.fire();
    }

    private add(folder: WorkspaceFolder): WorkspaceFolderContext {
        const key = folder.uri.toString();
        const existing = this.folders.get(key);
        if (existing) {
            return existing;
        }

        const folderContext = new WorkspaceFolderContext(this.createChildContainer(folder));
        this.folders.set(key, folderContext);

        return folderContext;
    }

    private remove(folder: WorkspaceFolder): void {
        const key = folder.uri.toString();
        const folderContext = this.folders.get(key);
        folderContext?.dispose();
        folderContext?.detach();
        this.folders.delete(key);
    }

    private showFolders(): void {
        this.ctrl.items.replace([]);
        for (const folderContext of this.contexts()) {
            folderContext.attach(this.ctrl, this.isMultiRoot());
        }
    }

    private async reloadTests(folderContexts: WorkspaceFolderContext[]): Promise<void> {
        await Promise.all(folderContexts.map(({ folder }) => this.client.reload(folder.uri)));
    }

    private isMultiRoot(): boolean {
        return this.folders.size > 1;
    }
}
