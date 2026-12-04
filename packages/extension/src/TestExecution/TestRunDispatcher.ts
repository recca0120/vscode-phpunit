import { inject, injectable } from 'inversify';
import {
    type CancellationToken,
    type TestItem,
    type TestRunRequest,
    type Uri,
    workspace,
} from 'vscode';
import type { FolderProject } from '../FolderProject';
import { WorkspaceFolderManager } from '../WorkspaceFolderManager';

@injectable()
export class TestRunDispatcher {
    constructor(@inject(WorkspaceFolderManager) private folderManager: WorkspaceFolderManager) {}

    async dispatch(request: TestRunRequest, cancellation: CancellationToken): Promise<void> {
        const projects = this.folderManager.projects();

        if (request.continuous) {
            for (const project of projects) {
                await project.watchManager.handleContinuousRun(request, cancellation);
            }
            return;
        }

        if (!request.include) {
            await Promise.all(
                projects.map((project) =>
                    project.runHandler.startTestRun(request, undefined, cancellation),
                ),
            );
            return;
        }

        const groups = this.groupTestItemsByFolder(request.include);

        await Promise.all(
            [...groups.values()].map(({ project, items }) =>
                project.runHandler.startTestRun(request, items, cancellation),
            ),
        );
    }

    private groupTestItemsByFolder(
        testItems: readonly TestItem[],
    ): Map<string, { project: FolderProject; items: TestItem[] }> {
        const groups = new Map<string, { project: FolderProject; items: TestItem[] }>();

        for (const testItem of testItems) {
            const uri = this.findTestItemUri(testItem);
            const folder = uri ? workspace.getWorkspaceFolder(uri) : undefined;
            const key = folder?.uri.toString();

            if (!key) {
                this.addToAllContainers(testItem, groups);
                continue;
            }

            if (!groups.has(key)) {
                const project = this.folderManager.projectOf(key);
                if (project) {
                    groups.set(key, { project, items: [] });
                }
            }
            groups.get(key)?.items.push(testItem);
        }

        return groups;
    }

    private addToAllContainers(
        testItem: TestItem,
        groups: Map<string, { project: FolderProject; items: TestItem[] }>,
    ): void {
        for (const project of this.folderManager.projects()) {
            if (!groups.has(project.key)) {
                groups.set(project.key, { project, items: [] });
            }
            groups.get(project.key)?.items.push(testItem);
        }
    }

    private findTestItemUri(item: TestItem): Uri | undefined {
        if (item.uri) {
            return item.uri;
        }
        for (const [, child] of item.children) {
            const uri = this.findTestItemUri(child);
            if (uri) {
                return uri;
            }
        }
        return undefined;
    }
}
