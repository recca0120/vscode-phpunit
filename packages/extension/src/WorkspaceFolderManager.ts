import { type Container, inject, injectable } from 'inversify';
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
import { FolderScope } from './FolderScope';
import type { ChildContainerFactory } from './types';
import { TYPES } from './types';

@injectable()
export class WorkspaceFolderManager {
    readonly onDidReload: Event<void>;
    private folders = new Map<string, FolderScope>();
    private pendingOperation = Promise.resolve();
    private readonly _onDidReload = new VscodeEventEmitter<void>();

    constructor(
        @inject(TYPES.ChildContainerFactory) private createChildContainer: ChildContainerFactory,
        @inject(TYPES.TestController) private ctrl: TestController,
    ) {
        this.onDidReload = this._onDidReload.event;
    }

    scopes(): FolderScope[] {
        return [...this.folders.values()];
    }

    scopeOf(key: string): FolderScope | undefined {
        return this.folders.get(key);
    }

    scopeAt(uri: Uri): FolderScope | undefined {
        const folder = workspace.getWorkspaceFolder(uri);
        return folder ? this.folders.get(folder.uri.toString()) : undefined;
    }

    getByKey(key: string): Container | undefined {
        return this.scopeOf(key)?.container;
    }

    getAll(): Container[] {
        return this.scopes().map((scope) => scope.container);
    }

    async initialize(): Promise<void> {
        for (const folder of workspace.workspaceFolders ?? []) {
            this.add(folder);
        }

        await Promise.all(
            this.scopes().map((scope) => scope.discovery.loadWorkspaceConfiguration()),
        );

        this.applyFolderRoots();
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
                const { needsReload, addedScopes } = this.handleFolderChange(event);

                if (needsReload) {
                    await this.reloadContainers();
                } else {
                    for (const scope of addedScopes) {
                        await scope.discovery.loadWorkspaceConfiguration();
                        await scope.discovery.reloadAll();
                    }
                }

                for (const scope of addedScopes) {
                    await this.startWatchingFolder(scope);
                }
                this._onDidReload.fire();
            }).catch((err) => {
                const message = err instanceof Error ? err.message : String(err);
                window.showErrorMessage(`PHPUnit: Failed to handle folder change: ${message}`);
            });
        });
    }

    dispose(): void {
        for (const scope of this.folders.values()) {
            this.cleanupScope(scope);
        }
        this.folders.clear();
        this.ctrl.items.replace([]);
        this._onDidReload.dispose();
    }

    [Symbol.iterator]() {
        return this.folders.values();
    }

    private add(folder: WorkspaceFolder): FolderScope {
        const key = folder.uri.toString();
        const existing = this.folders.get(key);
        if (existing) {
            return existing;
        }

        const scope = new FolderScope(this.createChildContainer(folder));
        this.folders.set(key, scope);
        return scope;
    }

    private runExclusive(fn: () => Promise<void>): Promise<void> {
        const operation = this.pendingOperation.then(fn);
        this.pendingOperation = operation.catch(() => {});
        return operation;
    }

    private async reloadContainers(): Promise<void> {
        await Promise.all(this.scopes().map((scope) => scope.discovery.reloadAll()));
    }

    private async startWatchingFolder(scope: FolderScope): Promise<void> {
        await scope.watcher.startWatching();
        scope.watchManager.setupFileChangeListener();
    }

    private setupFileChangeListeners(): void {
        for (const scope of this.scopes()) {
            scope.watchManager.setupFileChangeListener();
        }
    }

    private remove(folder: WorkspaceFolder): void {
        const key = folder.uri.toString();
        const scope = this.folders.get(key);
        if (scope) {
            this.cleanupScope(scope);
        }
        this.ctrl.items.delete(`folder:${key}`);
        this.folders.delete(key);
    }

    private applyFolderRoots(): void {
        const scopes = this.scopes();
        const isMulti = scopes.length > 1;

        for (const scope of scopes) {
            scope.tree.setRootItems(undefined);
        }

        this.ctrl.items.replace([]);

        if (isMulti) {
            for (const scope of scopes) {
                this.createFolderRoot(scope);
            }
        }
    }

    private handleFolderChange(event: {
        added: readonly WorkspaceFolder[];
        removed: readonly WorkspaceFolder[];
    }): { needsReload: boolean; addedScopes: FolderScope[] } {
        const prevCount = this.folders.size;

        for (const folder of event.added) {
            this.add(folder);
        }
        for (const folder of event.removed) {
            this.remove(folder);
        }

        const newCount = this.folders.size;
        const wasMulti = prevCount > 1;
        const isMulti = newCount > 1;
        const crossedBoundary = wasMulti !== isMulti;
        const addedScopes = event.added.flatMap((folder) => {
            const scope = this.scopeOf(folder.uri.toString());
            return scope ? [scope] : [];
        });

        if (crossedBoundary) {
            this.applyFolderRoots();
            return { needsReload: true, addedScopes };
        }

        if (isMulti) {
            for (const scope of addedScopes) {
                this.createFolderRoot(scope);
            }
        }

        return { needsReload: false, addedScopes };
    }

    private cleanupScope(scope: FolderScope): void {
        scope.watcher.dispose();
        scope.tree.clear();
        scope.fileChanged.dispose();
    }

    private createFolderRoot(scope: FolderScope): void {
        this.ctrl.items.add(scope.tree.createFolderRoot(scope.folder));
    }
}
