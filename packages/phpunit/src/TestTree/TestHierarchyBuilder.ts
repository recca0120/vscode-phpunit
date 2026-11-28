import type { PHPUnitXML } from '../PHPUnitXML/PHPUnitXML';
import { type TestDefinition, TestType } from '../types';
import { buildTestHierarchy, insertionSortText, type TestNode } from './TestHierarchy';

export interface ItemCollection<T> {
    get(id: string): T | undefined;
    add(item: T): void;
    replace(items: T[]): void;
    readonly size: number;
}

export interface TestRange {
    start: { line: number; character: number };
    end: { line: number; character: number };
}

export interface TestTreeItem<T> {
    id: string;
    children: ItemCollection<T>;
    canResolveChildren: boolean;
    sortText?: string;
    range?: TestRange;
    tags: readonly { id: string }[];
}

export abstract class TestHierarchyBuilder<T extends TestTreeItem<T>> {
    private testData = new Map<T, TestDefinition>();

    constructor(
        private rootItems: ItemCollection<T>,
        private phpUnitXML?: PHPUnitXML,
    ) {}

    build(tests: TestDefinition[]): Map<T, TestDefinition> {
        for (const node of buildTestHierarchy(tests, this.phpUnitXML)) {
            this.addNode(node, this.rootItems);
        }
        return this.testData;
    }

    protected abstract createItem(id: string, label: string, uri?: string): T;
    protected abstract createTag(id: string): { id: string };
    protected abstract createRange(def: TestDefinition): TestRange | undefined;

    protected formatLabel(testDefinition: TestDefinition): string {
        return testDefinition.label;
    }

    protected decorateItem(_testItem: T, _testDefinition: TestDefinition): void {}

    private addNode(node: TestNode, parentChildren: ItemCollection<T>) {
        const definition = node.definition;
        if (definition.type === TestType.namespace || definition.type === TestType.testsuite) {
            const branch = this.addBranch(node, parentChildren);
            for (const child of node.children) {
                this.addNode(child, branch.children);
            }
            return;
        }

        const testItem = this.createTestItem(
            node,
            node.sortText ?? insertionSortText(parentChildren.size),
        );
        parentChildren.add(testItem);
        this.testData.set(testItem, definition);

        if (!definition.children) {
            return;
        }

        testItem.children.replace(node.children.map((child) => this.createSubtree(child)));
    }

    private addBranch(node: TestNode, parentChildren: ItemCollection<T>): T {
        const definition = node.definition;
        let testItem = parentChildren.get(definition.id);
        if (!testItem) {
            testItem = this.createItem(definition.id, this.formatLabel(definition));
            testItem.canResolveChildren = node.canResolveChildren;
            testItem.sortText = node.sortText;
            parentChildren.add(testItem);
        }
        this.testData.set(testItem, definition);

        return testItem;
    }

    private createSubtree(node: TestNode): T {
        const testItem = this.createTestItem(node, node.sortText ?? insertionSortText(0));
        this.testData.set(testItem, node.definition);

        if (node.children.length > 0) {
            testItem.children.replace(node.children.map((child) => this.createSubtree(child)));
        }

        return testItem;
    }

    private createTestItem(node: TestNode, sortText: string): T {
        const definition = node.definition;
        const testItem = this.createItem(
            definition.id,
            this.formatLabel(definition),
            definition.file,
        );
        testItem.canResolveChildren = node.canResolveChildren;
        testItem.sortText = sortText;
        testItem.range = this.createRange(definition);

        if (node.tags.length > 0) {
            testItem.tags = node.tags.map((tag) => this.createTag(tag));
        }

        this.decorateItem(testItem, definition);

        return testItem;
    }
}
