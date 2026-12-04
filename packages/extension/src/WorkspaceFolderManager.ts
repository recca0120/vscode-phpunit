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
import { FolderProject } from './FolderProject';
import type { ChildContainerFactory } from './types';
import { TYPES } from './types';

@injectable()
export class WorkspaceFolderManager {
    readonly onDidReload: Event<void>;
    private folders = new Map<string, FolderProject>();
    private pendingOperation = Promise.resolve();
    private readonly _onDidReload = new VscodeEventEmitter<void>();

    constructor(
        @inject(TYPES.ChildContainerFactory) private createChildContainer: ChildContainerFactory,
        @inject(TYPES.TestController) private ctrl: TestController,
    ) {
        this.onDidReload = this._onDidReload.event;
    }

    projects(): FolderProject[] {
        return [...this.folders.values()];
    }

    projectOf(key: string): FolderProject | undefined {
        return this.folders.get(key);
    }

    projectAt(uri: Uri): FolderProject | undefined {
        const folder = workspace.getWorkspaceFolder(uri);
        return folder ? this.folders.get(folder.uri.toString()) : undefined;
    }

    getByKey(key: string): Container | undefined {
        return this.projectOf(key)?.container;
    }

    getAll(): Container[] {
        return this.projects().map((project) => project.container);
    }

    async initialize(): Promise<void> {
        for (const folder of workspace.workspaceFolders ?? []) {
            this.add(folder);
        }

        await Promise.all(
            this.projects().map((project) => project.discovery.loadWorkspaceConfiguration()),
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
                const { needsReload, addedProjects } = this.handleFolderChange(event);

                if (needsReload) {
                    await this.reloadContainers();
                } else {
                    for (const project of addedProjects) {
                        await project.discovery.loadWorkspaceConfiguration();
                        await project.discovery.reloadAll();
                    }
                }

                for (const project of addedProjects) {
                    await this.startWatchingFolder(project);
                }
                this._onDidReload.fire();
            }).catch((err) => {
                const message = err instanceof Error ? err.message : String(err);
                window.showErrorMessage(`PHPUnit: Failed to handle folder change: ${message}`);
            });
        });
    }

    dispose(): void {
        for (const project of this.folders.values()) {
            this.cleanupProject(project);
        }
        this.folders.clear();
        this.ctrl.items.replace([]);
        this._onDidReload.dispose();
    }

    [Symbol.iterator]() {
        return this.folders.values();
    }

    private add(folder: WorkspaceFolder): FolderProject {
        const key = folder.uri.toString();
        const existing = this.folders.get(key);
        if (existing) {
            return existing;
        }

        const project = new FolderProject(this.createChildContainer(folder));
        this.folders.set(key, project);
        return project;
    }

    private runExclusive(fn: () => Promise<void>): Promise<void> {
        const operation = this.pendingOperation.then(fn);
        this.pendingOperation = operation.catch(() => {});
        return operation;
    }

    private async reloadContainers(): Promise<void> {
        await Promise.all(this.projects().map((project) => project.discovery.reloadAll()));
    }

    private async startWatchingFolder(project: FolderProject): Promise<void> {
        await project.watcher.startWatching();
        project.watchManager.setupFileChangeListener();
    }

    private setupFileChangeListeners(): void {
        for (const project of this.projects()) {
            project.watchManager.setupFileChangeListener();
        }
    }

    private remove(folder: WorkspaceFolder): void {
        const key = folder.uri.toString();
        const project = this.folders.get(key);
        if (project) {
            this.cleanupProject(project);
        }
        this.ctrl.items.delete(`folder:${key}`);
        this.folders.delete(key);
    }

    private applyFolderRoots(): void {
        const projects = this.projects();
        const isMulti = projects.length > 1;

        for (const project of projects) {
            project.tree.setRootItems(undefined);
        }

        this.ctrl.items.replace([]);

        if (isMulti) {
            for (const project of projects) {
                this.createFolderRoot(project);
            }
        }
    }

    private handleFolderChange(event: {
        added: readonly WorkspaceFolder[];
        removed: readonly WorkspaceFolder[];
    }): { needsReload: boolean; addedProjects: FolderProject[] } {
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
        const addedProjects = event.added.flatMap((folder) => {
            const project = this.projectOf(folder.uri.toString());
            return project ? [project] : [];
        });

        if (crossedBoundary) {
            this.applyFolderRoots();
            return { needsReload: true, addedProjects };
        }

        if (isMulti) {
            for (const project of addedProjects) {
                this.createFolderRoot(project);
            }
        }

        return { needsReload: false, addedProjects };
    }

    private cleanupProject(project: FolderProject): void {
        project.watcher.dispose();
        project.tree.clear();
        project.fileChanged.dispose();
    }

    private createFolderRoot(project: FolderProject): void {
        this.ctrl.items.add(project.tree.createFolderRoot(project.folder));
    }
}
