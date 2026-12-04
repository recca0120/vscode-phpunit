import { inject, injectable } from 'inversify';
import {
    type CancellationToken,
    type TestItem,
    type TestRunRequest,
    type Uri,
    workspace,
} from 'vscode';
import type { FolderScope } from '../FolderScope';
import { WorkspaceFolderManager } from '../WorkspaceFolderManager';

@injectable()
export class TestRunDispatcher {
    constructor(@inject(WorkspaceFolderManager) private folderManager: WorkspaceFolderManager) {}

    async dispatch(request: TestRunRequest, cancellation: CancellationToken): Promise<void> {
        const scopes = this.folderManager.scopes();

        if (request.continuous) {
            for (const scope of scopes) {
                await scope.watchManager.handleContinuousRun(request, cancellation);
            }
            return;
        }

        if (!request.include) {
            await Promise.all(
                scopes.map((scope) =>
                    scope.runHandler.startTestRun(request, undefined, cancellation),
                ),
            );
            return;
        }

        const groups = this.groupTestItemsByFolder(request.include);

        await Promise.all(
            [...groups.values()].map(({ scope, items }) =>
                scope.runHandler.startTestRun(request, items, cancellation),
            ),
        );
    }

    private groupTestItemsByFolder(
        testItems: readonly TestItem[],
    ): Map<string, { scope: FolderScope; items: TestItem[] }> {
        const groups = new Map<string, { scope: FolderScope; items: TestItem[] }>();

        for (const testItem of testItems) {
            const uri = this.findTestItemUri(testItem);
            const folder = uri ? workspace.getWorkspaceFolder(uri) : undefined;
            const key = folder?.uri.toString();

            if (!key) {
                this.addToAllContainers(testItem, groups);
                continue;
            }

            if (!groups.has(key)) {
                const scope = this.folderManager.scopeOf(key);
                if (scope) {
                    groups.set(key, { scope, items: [] });
                }
            }
            groups.get(key)?.items.push(testItem);
        }

        return groups;
    }

    private addToAllContainers(
        testItem: TestItem,
        groups: Map<string, { scope: FolderScope; items: TestItem[] }>,
    ): void {
        for (const scope of this.folderManager.scopes()) {
            if (!groups.has(scope.key)) {
                groups.set(scope.key, { scope, items: [] });
            }
            groups.get(scope.key)?.items.push(testItem);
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
