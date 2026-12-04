import { inject, injectable } from 'inversify';
import {
    type CancellationToken,
    type TestItem,
    type TestRunRequest,
    type Uri,
    workspace,
} from 'vscode';
import type { WorkspaceFolderContext } from '../WorkspaceFolderContext';
import { WorkspaceFolderManager } from '../WorkspaceFolderManager';

@injectable()
export class TestRunDispatcher {
    constructor(@inject(WorkspaceFolderManager) private folderManager: WorkspaceFolderManager) {}

    async dispatch(request: TestRunRequest, cancellation: CancellationToken): Promise<void> {
        const folderContexts = this.folderManager.contexts();

        if (request.continuous) {
            for (const folderContext of folderContexts) {
                await folderContext.watchManager.handleContinuousRun(request, cancellation);
            }
            return;
        }

        if (!request.include) {
            await Promise.all(
                folderContexts.map((folderContext) =>
                    folderContext.runHandler.startTestRun(request, undefined, cancellation),
                ),
            );
            return;
        }

        const groups = this.groupTestItemsByFolder(request.include);

        await Promise.all(
            [...groups.values()].map(({ folderContext, items }) =>
                folderContext.runHandler.startTestRun(request, items, cancellation),
            ),
        );
    }

    private groupTestItemsByFolder(
        testItems: readonly TestItem[],
    ): Map<string, { folderContext: WorkspaceFolderContext; items: TestItem[] }> {
        const groups = new Map<
            string,
            { folderContext: WorkspaceFolderContext; items: TestItem[] }
        >();

        for (const testItem of testItems) {
            const uri = this.findTestItemUri(testItem);
            const folder = uri ? workspace.getWorkspaceFolder(uri) : undefined;
            const key = folder?.uri.toString();

            if (!key) {
                this.addToAllContainers(testItem, groups);
                continue;
            }

            if (!groups.has(key)) {
                const folderContext = this.folderManager.contextOf(key);
                if (folderContext) {
                    groups.set(key, { folderContext, items: [] });
                }
            }
            groups.get(key)?.items.push(testItem);
        }

        return groups;
    }

    private addToAllContainers(
        testItem: TestItem,
        groups: Map<string, { folderContext: WorkspaceFolderContext; items: TestItem[] }>,
    ): void {
        for (const folderContext of this.folderManager.contexts()) {
            if (!groups.has(folderContext.key)) {
                groups.set(folderContext.key, { folderContext, items: [] });
            }
            groups.get(folderContext.key)?.items.push(testItem);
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
