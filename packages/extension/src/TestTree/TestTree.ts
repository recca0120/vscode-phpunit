import { isDeepStrictEqual } from 'node:util';
import {
    datasetNaming,
    type IndexChange,
    notRunByOnly,
    type TestDefinition,
    TestIndex,
    type TestStarted,
    type TestSuites,
    TestType,
} from '@vscode-phpunit/phpunit';
import { inject, injectable } from 'inversify';
import type {
    Position,
    TestController,
    TestItem,
    TestItemCollection,
    TestRunRequest,
    Uri,
} from 'vscode';
import { URI } from 'vscode-uri';
import { Project } from '../Project';
import { TYPES } from '../types';
import { TestHierarchyBuilder } from './TestHierarchyBuilder';
import { TestItemRegistry } from './TestItemRegistry';
import { icon } from './TestItemText';

type TestsChange = Pick<IndexChange, 'parsed'> & { deleted: { uri: URI }[] };

type TestAnalysis = Pick<TestIndex, 'add' | 'update' | 'remove' | 'clear'>;

const pathOf = (item: TestItem): string[] => [...(item.parent ? pathOf(item.parent) : []), item.id];

const isInside = (item: TestItem, ancestor: TestItem): boolean => {
    const path = pathOf(item);

    return pathOf(ancestor).every((id, depth) => path[depth] === id);
};

const registryKey = (item: TestItem): string => item.uri?.toString() ?? item.id;

@injectable()
export class TestTree {
    private readonly registry = new TestItemRegistry();
    private readonly shownTests = new Map<string, TestDefinition[]>();
    private readonly reportedDataSets = new WeakSet<TestItem>();
    private folderItem?: TestItem;

    constructor(
        @inject(TYPES.TestController) private ctrl: TestController,
        @inject(Project) private project: TestSuites,
        @inject(TestIndex) private analysis: TestAnalysis,
    ) {}

    get rootItems(): TestItemCollection {
        return this.folderItem?.children ?? this.ctrl.items;
    }

    showAtRoot(): void {
        this.folderItem = undefined;
    }

    createFolderRoot(folder: { index: number; name: string; uri: Uri }): TestItem {
        const id = `folder:${folder.uri.toString()}`;
        const folderItem = this.ctrl.createTestItem(
            id,
            `${icon(TestType.workspace)} ${folder.name}`,
            folder.uri,
        );
        folderItem.sortText = String(folder.index).padStart(5, '0');
        folderItem.canResolveChildren = true;
        this.folderItem = folderItem;
        this.registry.register(registryKey(folderItem), folderItem, {
            type: TestType.workspace,
            id,
            label: folder.name,
        });

        return folderItem;
    }

    removeFolderRoot(): void {
        if (this.folderItem) {
            this.ctrl.items.delete(this.folderItem.id);
        }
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

    addDatasetChild(result: TestStarted): TestItem | undefined {
        const reported = datasetNaming.reportedBy(result, (id) => this.registry.definitionOf(id));
        if (!reported) {
            return undefined;
        }

        const { parentId, childDef } = reported;
        const dataSet =
            this.registry.itemOf(childDef.id) ?? this.createDatasetItem(parentId, childDef);
        if (!dataSet || this.reportedDataSets.has(dataSet)) {
            return undefined;
        }
        this.reportedDataSets.add(dataSet);

        return dataSet;
    }

    rememberReportedName(result: TestStarted): void {
        const definition = this.registry.definitionOf(result.id);
        if (definition?.type === TestType.dataset) {
            definition.reportedName = result.name;
        }
    }

    itemsInFile(uri: URI): TestItem[] {
        return this.registry
            .entriesIn(uri.toString())
            .filter(([, { type }]) => type === TestType.class)
            .map(([testItem]) => testItem);
    }

    itemsInFileCoveredBy(testItem: TestItem, uri: URI): TestItem[] {
        const items = this.itemsInFile(uri);

        return testItem.uri?.toString() === uri.toString()
            ? items
            : items.filter((item) => isInside(item, testItem));
    }

    itemsAt(uri: URI, position: Position): TestItem[] {
        const [closest] = this.itemsAround(uri, position);

        return closest ? [closest] : this.itemsInFile(uri);
    }

    itemsOf(request?: TestRunRequest) {
        if (!request?.include) {
            return undefined;
        }

        const tests = request.include
            .map((item) => this.registry.itemOf(item.id))
            .filter((item): item is TestItem => item !== undefined);

        return tests.length > 0 ? tests : undefined;
    }

    groups(): string[] {
        return this.registry.groups();
    }

    itemsInGroup(group: string): TestItem[] {
        return this.registry.itemsInGroup(group);
    }

    has(uri: URI): boolean {
        return this.shownTests.has(uri.toString());
    }

    files(): URI[] {
        return [...this.shownTests.keys()].map((file) => URI.parse(file));
    }

    notRunByOnly(queued: TestDefinition[]): TestDefinition[] {
        return notRunByOnly(queued, (file) => this.shownTests.get(URI.file(file).toString()) ?? []);
    }

    show(changed: URI, result: TestsChange) {
        for (const { uri, tests } of result.parsed) {
            if (uri.toString() === changed.toString() || !this.isShown(uri, tests)) {
                this.handleTestsParsed(uri, tests);
            }
            this.ctrl.invalidateTestResults(this.itemsInFile(uri));
        }
        for (const { uri } of result.deleted) {
            this.handleFileDeleted(uri);
        }
    }

    async add(uri: URI) {
        this.show(uri, await this.analysis.add(uri));
    }

    async update(uri: URI) {
        const result = await this.analysis.update(uri);
        this.show(uri, result);
        return result;
    }

    async remove(uri: URI) {
        const change = await this.analysis.remove(uri);
        this.show(uri, change);
        return change.deleted.find((file) => file.uri.toString() === uri.toString());
    }

    clear() {
        this.handleReset();
        this.analysis.clear();
    }

    private createDatasetItem(parentId: string, childDef: TestDefinition): TestItem | undefined {
        const parentItem = this.registry.itemOf(parentId);
        if (!parentItem) {
            return undefined;
        }

        const childItem = this.ctrl.createTestItem(
            childDef.id,
            `${icon(TestType.dataset)} ${childDef.label}`,
            parentItem.uri,
        );
        childItem.range = parentItem.range;
        parentItem.children.add(childItem);

        const uri = registryKey(parentItem);
        this.registry.register(uri, childItem, childDef);

        return childItem;
    }

    private isShown(uri: URI, tests: TestDefinition[]): boolean {
        return isDeepStrictEqual(this.shownTests.get(uri.toString()), tests);
    }

    private handleTestsParsed(uri: URI, tests: TestDefinition[]) {
        this.hideTests(uri, (testItem) => this.siblingsOf(testItem).delete(testItem.id));
        this.showTests(uri.toString(), tests);
    }

    private handleFileDeleted(uri: URI) {
        this.hideTests(uri, (testItem) => this.removeWithEmptyParents(testItem));
    }

    private showTests(file: string, tests: TestDefinition[]) {
        const builder = new TestHierarchyBuilder(this.ctrl, this.rootItems, this.project);
        for (const [testItem, testDef] of builder.build(tests)) {
            this.registry.register(file, testItem, testDef);
        }
        this.shownTests.set(file, [...tests]);
    }

    private hideTests(uri: URI, removeItem: (testItem: TestItem) => void) {
        const file = uri.toString();
        const hidden = this.itemsInFile(uri).filter((item) => item.uri?.toString() === file);
        for (const testItem of hidden) {
            removeItem(testItem);
        }
        this.registry.unregisterFile(file);
        this.shownTests.delete(file);

        const filesWithSameTests = new Set(hidden.flatMap(({ id }) => this.registry.filesOf(id)));
        for (const other of filesWithSameTests) {
            this.showTests(other, this.shownTests.get(other) ?? []);
        }
    }

    private handleReset() {
        this.shownTests.clear();
        const workspaceDefs = this.registry.entriesOfType(TestType.workspace);

        const keepIds = new Set(workspaceDefs.map(([item]) => item.id));
        for (const [id] of this.rootItems) {
            if (!keepIds.has(id)) {
                this.rootItems.delete(id);
            }
        }
        this.registry.clear();

        for (const [testItem, testDef] of workspaceDefs) {
            this.registry.register(registryKey(testItem), testItem, testDef);
        }
    }

    private itemsAround(uri: URI, { line }: Position): TestItem[] {
        return this.registry
            .entriesIn(uri.toString())
            .filter(([, { type }]) => type === TestType.describe || type === TestType.method)
            .map(([testItem]) => testItem)
            .filter(({ range }) => range && range.start.line <= line && line <= range.end.line)
            .sort((a, b) => (b.range?.start.line ?? 0) - (a.range?.start.line ?? 0));
    }

    private removeWithEmptyParents(testItem: TestItem) {
        const siblings = this.siblingsOf(testItem);
        siblings.delete(testItem.id);
        if (testItem.parent && siblings !== this.rootItems && siblings.size === 0) {
            this.removeWithEmptyParents(testItem.parent);
        }
    }

    private siblingsOf(testItem: TestItem): TestItemCollection {
        return testItem.parent?.children ?? this.rootItems;
    }
}
