import { inject, injectable } from 'inversify';
import {
    type Disposable,
    type Event,
    type TestController,
    type Uri,
    EventEmitter as VscodeEventEmitter,
    type WorkspaceFolder,
    window,
    workspace,
} from 'vscode';
import type { ChildContainerFactory } from './types';
import { TYPES } from './types';
import { WorkspaceFolderContext } from './WorkspaceFolderContext';

@injectable()
export class WorkspaceFolderManager {
    readonly onDidReload: Event<void>;
    private folders = new Map<string, WorkspaceFolderContext>();
    private pendingOperation = Promise.resolve();
    private readonly _onDidReload = new VscodeEventEmitter<void>();

    constructor(
        @inject(TYPES.ChildContainerFactory) private createChildContainer: ChildContainerFactory,
        @inject(TYPES.TestController) private ctrl: TestController,
    ) {
        this.onDidReload = this._onDidReload.event;
    }

    contexts(): WorkspaceFolderContext[] {
        return [...this.folders.values()];
    }

    contextOf(key: string): WorkspaceFolderContext | undefined {
        return this.folders.get(key);
    }

    contextAt(uri: Uri): WorkspaceFolderContext | undefined {
        const folder = workspace.getWorkspaceFolder(uri);
        return folder ? this.folders.get(folder.uri.toString()) : undefined;
    }

    async initialize(): Promise<void> {
        for (const folder of workspace.workspaceFolders ?? []) {
            this.add(folder);
        }

        await Promise.all(
            this.contexts().map((folderContext) =>
                folderContext.discovery.loadWorkspaceConfiguration(),
            ),
        );

        this.attachAll();
        this.setupFileChangeListeners();
    }

    enqueue(fn: () => Promise<void>): Promise<void> {
        return this.runExclusive(fn);
    }

    async reload(): Promise<void> {
        await this.reloadContainers();
        this._onDidReload.fire();
    }

    reloadAll(): Promise<void> {
        return this.runExclusive(() => this.reload());
    }

    registerFolderChangeListener(): Disposable {
        return workspace.onDidChangeWorkspaceFolders((event) => {
            this.runExclusive(async () => {
                const { needsReload, addedContexts } = this.handleFolderChange(event);

                if (needsReload) {
                    await this.reloadContainers();
                } else {
                    for (const folderContext of addedContexts) {
                        await folderContext.discovery.loadWorkspaceConfiguration();
                        await folderContext.discovery.reloadAll();
                    }
                }

                for (const folderContext of addedContexts) {
                    await this.startWatchingFolder(folderContext);
                }
                this._onDidReload.fire();
            }).catch((err) => {
                const message = err instanceof Error ? err.message : String(err);
                window.showErrorMessage(`PHPUnit: Failed to handle folder change: ${message}`);
            });
        });
    }

    dispose(): void {
        for (const folderContext of this.folders.values()) {
            this.cleanupContext(folderContext);
        }
        this.folders.clear();
        this.ctrl.items.replace([]);
        this._onDidReload.dispose();
    }

    [Symbol.iterator]() {
        return this.folders.values();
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

    private runExclusive(fn: () => Promise<void>): Promise<void> {
        const operation = this.pendingOperation.then(fn);
        this.pendingOperation = operation.catch(() => {});
        return operation;
    }

    private async reloadContainers(): Promise<void> {
        await Promise.all(
            this.contexts().map((folderContext) => folderContext.discovery.reloadAll()),
        );
    }

    private async startWatchingFolder(folderContext: WorkspaceFolderContext): Promise<void> {
        await folderContext.watcher.startWatching();
        folderContext.watchManager.setupFileChangeListener();
    }

    private setupFileChangeListeners(): void {
        for (const folderContext of this.contexts()) {
            folderContext.watchManager.setupFileChangeListener();
        }
    }

    private remove(folder: WorkspaceFolder): void {
        const key = folder.uri.toString();
        const folderContext = this.folders.get(key);
        if (folderContext) {
            this.cleanupContext(folderContext);
            folderContext.detach(this.ctrl);
        }
        this.folders.delete(key);
    }

    private handleFolderChange(event: {
        added: readonly WorkspaceFolder[];
        removed: readonly WorkspaceFolder[];
    }): { needsReload: boolean; addedContexts: WorkspaceFolderContext[] } {
        const wasMultiRoot = this.isMultiRoot();

        for (const folder of event.added) {
            this.add(folder);
        }
        for (const folder of event.removed) {
            this.remove(folder);
        }

        const addedContexts = event.added.flatMap((folder) => {
            const folderContext = this.contextOf(folder.uri.toString());
            return folderContext ? [folderContext] : [];
        });

        if (wasMultiRoot !== this.isMultiRoot()) {
            this.attachAll();
            return { needsReload: true, addedContexts };
        }

        if (this.isMultiRoot()) {
            for (const folderContext of addedContexts) {
                folderContext.attach(this.ctrl, true);
            }
        }

        return { needsReload: false, addedContexts };
    }

    private isMultiRoot(): boolean {
        return this.folders.size > 1;
    }

    private attachAll(): void {
        this.ctrl.items.replace([]);

        for (const folderContext of this.contexts()) {
            folderContext.attach(this.ctrl, this.isMultiRoot());
        }
    }

    private cleanupContext(folderContext: WorkspaceFolderContext): void {
        folderContext.watcher.dispose();
        folderContext.tree.clear();
        folderContext.fileChanged.dispose();
    }
}
