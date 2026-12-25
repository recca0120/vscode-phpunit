import { inject, injectable } from 'inversify';
import type { CancellationToken, TestItem, TestRunRequest, Uri } from 'vscode';
import type { WorkspaceFolderContext } from './WorkspaceFolderContext';
import { WorkspaceFolderManager } from './WorkspaceFolderManager';

@injectable()
export class RunDispatcher {
    constructor(@inject(WorkspaceFolderManager) private folderManager: WorkspaceFolderManager) {}

    async dispatch(request: TestRunRequest, cancellation: CancellationToken): Promise<void> {
        const folderContexts = this.folderManager.contexts();

        if (request.continuous) {
            for (const folderContext of folderContexts) {
                await folderContext.continuousRunManager.handleContinuousRun(request, cancellation);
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
            for (const folderContext of this.foldersOf(testItem)) {
                const items = groups.get(folderContext) ?? [];
                items.push(testItem);
                groups.set(folderContext, items);
            }
        }

        return groups;
    }

    private foldersOf(testItem: TestItem): WorkspaceFolderContext[] {
        const uri = this.findTestItemUri(testItem);
        const folderContext = uri && this.folderManager.contextAt(uri);

        return folderContext ? [folderContext] : this.folderManager.contexts();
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
