import {
    buildTestHierarchy,
    type PHPUnitXML,
    type TestDefinition,
    type TestNode,
    TestType,
} from '@vscode-phpunit/phpunit';
import {
    Position,
    Range,
    type TestController,
    type TestItem,
    type TestItemCollection,
    TestTag,
    Uri,
} from 'vscode';
import { TestItemText } from './TestItemText';

export { icon } from './TestItemText';

export const GROUP_TAG_PREFIX = 'group:';

const insertionSortText = (index: number): string => String(index).padStart(5, '0');

const tagsOf = (node: TestNode): TestTag[] => {
    const suite = node.definition.testsuite;
    return [
        ...node.groups.map((group) => `${GROUP_TAG_PREFIX}${group}`),
        ...(suite ? [`suite:${suite}`] : []),
    ].map((tag) => new TestTag(tag));
};

export class TestHierarchyBuilder {
    private testData = new Map<TestItem, TestDefinition>();

    constructor(
        private ctrl: TestController,
        private rootItems: TestItemCollection = ctrl.items,
        private phpUnitXML?: PHPUnitXML,
    ) {}

    build(tests: TestDefinition[]): Map<TestItem, TestDefinition> {
        for (const node of buildTestHierarchy(tests, this.phpUnitXML)) {
            this.addNode(node, this.rootItems);
        }
        return this.testData;
    }

    private addNode(node: TestNode, parentChildren: TestItemCollection) {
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
            definition.type === TestType.class
                ? definition.id
                : insertionSortText(parentChildren.size),
        );
        parentChildren.add(testItem);
        this.testData.set(testItem, definition);
        testItem.children.replace(
            node.children.map((child, index) => this.createSubtree(child, index)),
        );
    }

    private addBranch(node: TestNode, parentChildren: TestItemCollection): TestItem {
        const definition = node.definition;
        let testItem = parentChildren.get(definition.id);
        if (!testItem) {
            testItem = this.ctrl.createTestItem(
                definition.id,
                new TestItemText(definition).label(),
            );
            testItem.canResolveChildren = true;
            testItem.sortText = definition.id;
            parentChildren.add(testItem);
        }
        this.testData.set(testItem, definition);

        return testItem;
    }

    private createSubtree(node: TestNode, index: number): TestItem {
        const testItem = this.createTestItem(node, insertionSortText(index));
        this.testData.set(testItem, node.definition);

        if (node.children.length > 0) {
            testItem.children.replace(
                node.children.map((child, childIndex) => this.createSubtree(child, childIndex)),
            );
        }

        return testItem;
    }

    private createTestItem(node: TestNode, sortText: string): TestItem {
        const definition = node.definition;
        const testItem = this.ctrl.createTestItem(
            definition.id,
            new TestItemText(definition).label(),
            definition.file ? Uri.file(definition.file) : undefined,
        );
        testItem.canResolveChildren = definition.type === TestType.class;
        testItem.sortText = sortText;
        testItem.range = this.createRange(definition);

        const tags = tagsOf(node);
        if (tags.length > 0) {
            testItem.tags = tags;
        }

        testItem.description = new TestItemText(definition).description();

        return testItem;
    }

    private createRange(definition: TestDefinition) {
        return new Range(
            new Position((definition.start?.line ?? 1) - 1, definition.start?.character ?? 0),
            new Position((definition.end?.line ?? 1) - 1, definition.end?.character ?? 0),
        );
    }
}
