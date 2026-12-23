import { isDeepStrictEqual } from 'node:util';
import {
    type IndexChange,
    PHPUnitXML,
    type TestDefinition,
    TestIndex,
    type TestStarted,
    TestType,
} from '@vscode-phpunit/phpunit';
import { inject, injectable } from 'inversify';
import type {
    Position,
    TestController,
    TestItem,
    TestItemCollection,
    TestRunRequest,
    WorkspaceFolder,
} from 'vscode';
import type { URI } from 'vscode-uri';
import { TYPES } from '../types';
import { TestHierarchyBuilder } from './TestHierarchyBuilder';
import { TestItemFinder } from './TestItemFinder';
import { TestItemRegistry } from './TestItemRegistry';
import { icon } from './TestItemText';

const registryKey = (item: TestItem): string => item.uri?.toString() ?? item.id;

@injectable()
export class TestTree {
    private readonly registry = new TestItemRegistry();
    private readonly finder = new TestItemFinder(this.registry);
    private readonly shownTests = new Map<string, TestDefinition[]>();
    private folderItem: TestItem | undefined;

    constructor(
        @inject(TYPES.TestController) private ctrl: TestController,
        @inject(PHPUnitXML) private phpUnitXML: PHPUnitXML,
        @inject(TestIndex) private testIndex: TestIndex,
    ) {}

    get rootItems(): TestItemCollection {
        return this.folderItem?.children ?? this.ctrl.items;
    }

    createFolderRoot(folder: Pick<WorkspaceFolder, 'index' | 'name' | 'uri'>): TestItem {
        const item = this.ctrl.createTestItem(
            `folder:${folder.uri.toString()}`,
            `${icon(TestType.workspace)} ${folder.name}`,
            folder.uri,
        );
        item.sortText = String(folder.index).padStart(5, '0');
        item.canResolveChildren = true;
        this.folderItem = item;
        this.registry.register(registryKey(item), item, {
            type: TestType.workspace,
            id: item.id,
            label: folder.name,
        });

        return item;
    }

    removeFolderRoot(): void {
        this.folderItem = undefined;
    }

    markError(message: string | undefined): boolean {
        if (!this.folderItem) {
            return false;
        }
        this.folderItem.error = message;

        return true;
    }

    markBusy(busy: boolean): void {
        if (this.folderItem) {
            this.folderItem.busy = busy;
        }
    }

    definitionOf(testItem: TestItem): TestDefinition | undefined {
        return this.registry.definitionOf(testItem.id);
    }

    itemsInFile(uri: URI): TestItem[] {
        return this.finder.inFile(uri);
    }

    itemsAt(uri: URI, position: Position): TestItem[] {
        return this.finder.at(uri, position);
    }

    itemsOf(request?: TestRunRequest): TestItem[] | undefined {
        return this.finder.of(request);
    }

    groups(): string[] {
        return this.registry.groups();
    }

    itemsInGroup(group: string): TestItem[] {
        return this.registry.itemsInGroup(group);
    }

    has(uri: URI) {
        return this.testIndex.has(uri);
    }

    files() {
        return this.testIndex.files();
    }

    async add(uri: URI) {
        this.showChange(uri, await this.testIndex.add(uri));
    }

    async update(uri: URI) {
        const change = await this.testIndex.update(uri);
        this.showChange(uri, change);

        return change;
    }

    async remove(uri: URI) {
        const change = await this.testIndex.remove(uri);
        this.showChange(uri, change);

        return change.deleted.find((file) => file.uri.toString() === uri.toString());
    }

    clear() {
        const folders = this.registry.entriesOfType(TestType.workspace);
        const folderIds = new Set(folders.map(([item]) => item.id));
        for (const [id] of this.rootItems) {
            if (!folderIds.has(id)) {
                this.rootItems.delete(id);
            }
        }

        this.shownTests.clear();
        this.registry.clear();
        for (const [item, definition] of folders) {
            this.registry.register(registryKey(item), item, definition);
        }
        this.testIndex.clear();
    }

    addDatasetChild(result: TestStarted): TestItem | undefined {
        const added = this.testIndex.addDatasetChild(result);
        if (!added) {
            return undefined;
        }

        return (
            this.registry.itemOf(added.childDef.id) ??
            this.createDatasetItem(added.parentId, added.childDef)
        );
    }

    rememberReportedName(result: TestStarted): void {
        const definition = this.registry.definitionOf(result.id);
        if (definition?.type === TestType.dataset) {
            definition.reportedName = result.name;
        }
    }

    private createDatasetItem(parentId: string, definition: TestDefinition): TestItem | undefined {
        const parent = this.registry.itemOf(parentId);
        if (!parent) {
            return undefined;
        }

        const item = this.ctrl.createTestItem(
            definition.id,
            `${icon(TestType.dataset)} ${definition.label}`,
            parent.uri,
        );
        item.range = parent.range;
        parent.children.add(item);
        this.registry.register(registryKey(parent), item, definition);

        return item;
    }

    private showChange(changed: URI, { parsed, deleted }: IndexChange) {
        for (const { uri, tests } of parsed) {
            if (uri.toString() === changed.toString() || !this.isShown(uri, tests)) {
                this.showFile(uri, tests);
            }
            this.ctrl.invalidateTestResults(this.itemsInFile(uri));
        }
        for (const { uri } of deleted) {
            this.hideFile(uri);
        }
    }

    private isShown(uri: URI, tests: TestDefinition[]): boolean {
        return isDeepStrictEqual(this.shownTests.get(uri.toString()), tests);
    }

    private showFile(uri: URI, tests: TestDefinition[]) {
        for (const item of this.itemsInFile(uri)) {
            this.siblingsOf(item).delete(item.id);
        }
        this.registry.unregisterFile(uri.toString());

        const builder = new TestHierarchyBuilder(this.ctrl, this.rootItems, this.phpUnitXML);
        for (const [item, definition] of builder.build(tests)) {
            this.registry.register(uri.toString(), item, definition);
        }
        this.shownTests.set(uri.toString(), [...tests]);
    }

    private hideFile(uri: URI) {
        for (const item of this.itemsInFile(uri)) {
            this.removeWithEmptyParents(item);
        }
        this.registry.unregisterFile(uri.toString());
        this.shownTests.delete(uri.toString());
    }

    private removeWithEmptyParents(item: TestItem) {
        const siblings = this.siblingsOf(item);
        siblings.delete(item.id);
        if (item.parent && siblings !== this.rootItems && siblings.size === 0) {
            this.removeWithEmptyParents(item.parent);
        }
    }

    private siblingsOf(item: TestItem): TestItemCollection {
        return item.parent?.children ?? this.rootItems;
    }
}
