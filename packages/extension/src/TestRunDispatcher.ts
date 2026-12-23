import { inject, injectable } from 'inversify';
import {
    type CancellationToken,
    type TestItem,
    type TestRunRequest,
    type Uri,
    workspace,
} from 'vscode';
import type { WorkspaceFolderContext } from './WorkspaceFolderContext';
import { WorkspaceFolderManager } from './WorkspaceFolderManager';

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

        await Promise.all(
            [...this.groupByFolder(request.include)].map(([folderContext, items]) =>
                folderContext.runHandler.startTestRun(request, items, cancellation),
            ),
        );
    }

    private groupByFolder(testItems: readonly TestItem[]): Map<WorkspaceFolderContext, TestItem[]> {
        const groups = new Map<WorkspaceFolderContext, TestItem[]>();
        for (const testItem of testItems) {
            for (const folderContext of this.contextsOf(testItem)) {
                const items = groups.get(folderContext) ?? [];
                items.push(testItem);
                groups.set(folderContext, items);
            }
        }

        return groups;
    }

    private contextsOf(testItem: TestItem): WorkspaceFolderContext[] {
        const uri = this.findUri(testItem);
        if (!uri || !workspace.getWorkspaceFolder(uri)) {
            return this.folderManager.contexts();
        }
        const folderContext = this.folderManager.contextAt(uri);

        return folderContext ? [folderContext] : [];
    }

    private findUri(item: TestItem): Uri | undefined {
        if (item.uri) {
            return item.uri;
        }
        for (const [, child] of item.children) {
            const uri = this.findUri(child);
            if (uri) {
                return uri;
            }
        }

        return undefined;
    }
}
