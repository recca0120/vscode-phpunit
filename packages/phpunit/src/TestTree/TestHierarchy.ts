import { datasetNaming } from '../Dataset/DatasetNaming';
import type { PHPUnitXML } from '../PHPUnitXML/PHPUnitXML';
import { TestIdentifierFactory } from '../TestIdentifier/TestIdentifierFactory';
import { type TestDefinition, TestType } from '../types';

export type TestNode = {
    definition: TestDefinition;
    sortText?: string;
    canResolveChildren: boolean;
    tags: string[];
    children: TestNode[];
};

const GROUP_TAG_PREFIX = 'group:';

export const insertionSortText = (index: number): string => String(index).padStart(5, '0');

export const buildTestHierarchy = (
    tests: TestDefinition[],
    phpUnitXML?: PHPUnitXML,
): TestNode[] => {
    const multiSuite = (phpUnitXML?.testSuiteNames() ?? []).length > 1;
    const roots: TestNode[] = [];

    const addNode = (test: TestDefinition, siblings: TestNode[]) => {
        if (test.type === TestType.namespace) {
            addNamespace(test, siblings);
            return;
        }
        if (
            test.type !== TestType.class &&
            test.type !== TestType.describe &&
            test.type !== TestType.method
        ) {
            return;
        }

        const node = testNode(test, test.type === TestType.class ? test.id : undefined, []);
        siblings.push({
            ...node,
            children: (test.children ?? []).map((child, index) =>
                childNode(child, index, node.tags),
            ),
        });
    };

    const addNamespace = (test: TestDefinition, siblings: TestNode[]) => {
        const parent = multiSuite ? suiteChildren(test, siblings) : siblings;
        const skipParts = multiSuite ? suiteNamespacePrefixLength(test, phpUnitXML) : 0;
        const children = namespaceChildren(test, parent, skipParts);

        for (const child of test.children ?? []) {
            addNode(child, children);
        }
    };

    for (const test of tests) {
        addNode(test, roots);
    }

    return roots;
};

const testNode = (
    test: TestDefinition,
    sortText: string | undefined,
    inheritedTags: string[],
): TestNode => {
    if (!test.file) {
        throw new Error(`Test definition ${test.id} has no file`);
    }

    const ownTags = [
        ...((test.annotations?.group as string[]) ?? []).map(
            (group) => `${GROUP_TAG_PREFIX}${group}`,
        ),
        ...(test.testsuite ? [`suite:${test.testsuite}`] : []),
    ];

    return {
        definition: test,
        sortText,
        canResolveChildren: test.type === TestType.class,
        tags: [...ownTags, ...inheritedTags.filter((tag) => !ownTags.includes(tag))],
        children: [],
    };
};

const childNode = (test: TestDefinition, index: number, parentTags: string[]): TestNode => {
    const node = testNode(
        test,
        insertionSortText(index),
        parentTags.filter((tag) => tag.startsWith(GROUP_TAG_PREFIX)),
    );
    const dataset = (test.annotations?.dataset as string[] | undefined) ?? [];
    const children = [...(test.children ?? []), ...datasetNaming.fromAnnotations(test, dataset)];

    return {
        ...node,
        children: children.map((child, childIndex) => childNode(child, childIndex, node.tags)),
    };
};

const branchNode = (definition: TestDefinition, siblings: TestNode[]): TestNode => {
    const existing = siblings.find((node) => node.definition.id === definition.id);
    if (existing) {
        return existing;
    }

    const node: TestNode = {
        definition,
        sortText: definition.id,
        canResolveChildren: true,
        tags: [],
        children: [],
    };
    siblings.push(node);

    return node;
};

const suiteChildren = (test: TestDefinition, siblings: TestNode[]): TestNode[] => {
    const suiteName = test.testsuite;
    if (!suiteName) {
        return siblings;
    }

    return branchNode(
        {
            type: TestType.testsuite,
            id: `testsuite:${suiteName}`,
            label: suiteName,
            testsuite: suiteName,
        },
        siblings,
    ).children;
};

const namespaceChildren = (
    test: TestDefinition,
    siblings: TestNode[],
    skipParts: number,
): TestNode[] => {
    const identifier = TestIdentifierFactory.create(test.classFQN ?? '');
    const parts = (test.label?.split('\\') ?? []).filter((value) => !!value);
    const type = TestType.namespace;

    let children = siblings;
    for (const [index, part] of parts.entries()) {
        if (index < skipParts) {
            continue;
        }

        const classFQN = parts.slice(0, index + 1).join('\\');
        children = branchNode(
            {
                type,
                id: identifier.uniqueId({ type, classFQN }),
                namespace: classFQN,
                label: identifier.generateLabel({ type, classFQN: part }),
            },
            children,
        ).children;
    }

    return children;
};

const suiteNamespacePrefixLength = (test: TestDefinition, phpUnitXML?: PHPUnitXML): number => {
    const suiteName = test.testsuite;
    if (!suiteName || !phpUnitXML) {
        return 0;
    }

    const namespaceParts = (test.label?.split('\\') ?? []).filter(Boolean);
    const matches = phpUnitXML
        .testSuiteDirectories(suiteName)
        .map((directory) => directory.split(/[/\\]/).filter(Boolean))
        .filter(
            (dirParts) =>
                dirParts.length <= namespaceParts.length &&
                dirParts.every(
                    (dirPart, index) =>
                        dirPart.toLowerCase() === namespaceParts[index].toLowerCase(),
                ),
        );

    return Math.max(0, ...matches.map((dirParts) => dirParts.length));
};
