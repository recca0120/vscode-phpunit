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

const TEST_ICONS: Record<TestType, string> = {
    [TestType.workspace]: '$(folder)',
    [TestType.testsuite]: '$(symbol-namespace)',
    [TestType.namespace]: '$(symbol-namespace)',
    [TestType.class]: '$(symbol-class)',
    [TestType.method]: '$(symbol-method)',
    [TestType.describe]: '$(symbol-class)',
    [TestType.dataset]: '$(symbol-enum-member)',
};

export function icon(type: TestType): string {
    return TEST_ICONS[type] ?? '';
}

function resolveConditionalSkipDescription(conditionalSkip: 'onCi' | 'locally'): string {
    return conditionalSkip === 'onCi' ? 'skips on CI' : 'skips locally';
}

function resolveTodoDescription(
    annotations: NonNullable<TestDefinition['annotations']>,
): string | undefined {
    const parts: string[] = [];
    if (annotations.todoAssignee) {
        parts.push(`assigned: ${annotations.todoAssignee}`);
    }
    if (annotations.todoIssue) {
        parts.push(`issue #${annotations.todoIssue}`);
    }

    return parts.join(', ') || undefined;
}

export const GROUP_TAG_PREFIX = 'group:';

const insertionSortText = (index: number): string => String(index).padStart(5, '0');

const tagsOf = (node: TestNode): TestTag[] => {
    const suite = node.definition.testsuite;
    return [
        ...node.groups.map((group) => `${GROUP_TAG_PREFIX}${group}`),
        ...(suite ? [`suite:${suite}`] : []),
    ].map((tag) => new TestTag(tag));
};

const ANNOTATION_ICONS: Array<[keyof NonNullable<TestDefinition['annotations']>, string]> = [
    ['only', '$(target)'],
    ['skipped', '$(circle-slash)'],
    ['todo', '$(issue-draft)'],
    ['conditionalSkip', '$(question)'],
    ['dataProvider', '$(symbol-enum)'],
    ['browserTest', '$(globe)'],
];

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
            testItem = this.ctrl.createTestItem(definition.id, this.formatLabel(definition));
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
            this.formatLabel(definition),
            definition.file ? Uri.file(definition.file) : undefined,
        );
        testItem.canResolveChildren = definition.type === TestType.class;
        testItem.sortText = sortText;
        testItem.range = this.createRange(definition);

        const tags = tagsOf(node);
        if (tags.length > 0) {
            testItem.tags = tags;
        }

        testItem.description = this.resolveDescription(definition);

        return testItem;
    }

    private createRange(definition: TestDefinition) {
        return new Range(
            new Position((definition.start?.line ?? 1) - 1, definition.start?.character ?? 0),
            new Position((definition.end?.line ?? 1) - 1, definition.end?.character ?? 0),
        );
    }

    private formatLabel(testDefinition: TestDefinition): string {
        const prefix = this.resolveIconPrefix(testDefinition);

        return prefix ? `${prefix} ${testDefinition.label}` : testDefinition.label;
    }

    private resolveWinningAnnotation(
        testDefinition: TestDefinition,
    ): (typeof ANNOTATION_ICONS)[number] | undefined {
        if (testDefinition.type !== TestType.method) {
            return undefined;
        }

        const annotations = testDefinition.annotations;
        return ANNOTATION_ICONS.find(([key]) => annotations?.[key]);
    }

    private resolveIconPrefix(testDefinition: TestDefinition): string {
        return this.resolveWinningAnnotation(testDefinition)?.[1] ?? icon(testDefinition.type);
    }

    private resolveDescription(testDefinition: TestDefinition): string | undefined {
        const winningKey = this.resolveWinningAnnotation(testDefinition)?.[0];
        const annotations = testDefinition.annotations;

        if (winningKey === 'conditionalSkip' && annotations?.conditionalSkip) {
            return resolveConditionalSkipDescription(annotations.conditionalSkip);
        }
        if (annotations?.todo) {
            return resolveTodoDescription(annotations);
        }

        return undefined;
    }
}
