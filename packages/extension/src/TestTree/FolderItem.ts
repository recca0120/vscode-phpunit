import { TestType } from '@vscode-phpunit/phpunit';
import type { TestController, TestItem, TestItemCollection, WorkspaceFolder } from 'vscode';
import { icon } from './TestHierarchyBuilder';

export type Folder = Pick<WorkspaceFolder, 'index' | 'name' | 'uri'>;

export class FolderItem {
    private item: TestItem | undefined;

    constructor(private readonly ctrl: TestController) {}

    get children(): TestItemCollection {
        return this.item?.children ?? this.ctrl.items;
    }

    show(folder: Folder): TestItem {
        const item = this.ctrl.createTestItem(
            `folder:${folder.uri.toString()}`,
            `${icon(TestType.workspace)} ${folder.name}`,
            folder.uri,
        );
        item.sortText = String(folder.index).padStart(5, '0');
        item.canResolveChildren = true;
        this.item = item;

        return item;
    }

    hide(): void {
        this.item = undefined;
    }

    isShown(): boolean {
        return this.item !== undefined;
    }

    markError(message: string | undefined): void {
        if (this.item) {
            this.item.error = message;
        }
    }

    markBusy(busy: boolean): void {
        if (this.item) {
            this.item.busy = busy;
        }
    }
}
