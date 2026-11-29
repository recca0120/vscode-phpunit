import { describe, expect, it } from 'vitest';
import { PHPUnitXML } from '../PHPUnitXML/PHPUnitXML';
import { type TestDefinition, TestType } from '../types';
import { buildTestHierarchy, type TestNode } from './TestHierarchy';

type Shape = {
    id: string;
    label: string;
    sortText?: string;
    canResolveChildren: boolean;
    tags: string[];
    children: Shape[];
};

const shapeOf = (nodes: TestNode[]): Shape[] =>
    nodes.map((node) => ({
        id: node.definition.id,
        label: node.definition.label,
        sortText: node.sortText,
        canResolveChildren: node.canResolveChildren,
        tags: node.tags,
        children: shapeOf(node.children),
    }));

const namespaceNode = (id: string, label: string, children: Shape[]): Shape => ({
    id,
    label,
    sortText: id,
    canResolveChildren: true,
    tags: [],
    children,
});

const exampleClass = (
    namespace: string,
    className: string,
    extra: Partial<TestDefinition> = {},
) => ({
    type: TestType.class,
    id: `${namespace}\\${className}`,
    label: className,
    className,
    classFQN: `${namespace}\\${className}`,
    file: `/tmp/${className}.php`,
    start: { line: 1, character: 0 },
    end: { line: 20, character: 0 },
    ...extra,
});

describe('buildTestHierarchy', () => {
    it('splits a namespace into nested namespace nodes', () => {
        const tests: TestDefinition[] = [
            {
                type: TestType.namespace,
                id: 'namespace:App\\Tests\\Unit',
                label: 'App\\Tests\\Unit',
                classFQN: 'App\\Tests\\Unit\\ExampleTest',
                children: [exampleClass('App\\Tests\\Unit', 'ExampleTest')],
            },
        ];

        expect(shapeOf(buildTestHierarchy(tests))).toEqual([
            namespaceNode('namespace:App', 'App', [
                namespaceNode('namespace:Tests (App\\Tests)', 'Tests', [
                    namespaceNode('namespace:Unit (App\\Tests\\Unit)', 'Unit', [
                        {
                            id: 'App\\Tests\\Unit\\ExampleTest',
                            label: 'ExampleTest',
                            sortText: 'App\\Tests\\Unit\\ExampleTest',
                            canResolveChildren: true,
                            tags: [],
                            children: [],
                        },
                    ]),
                ]),
            ]),
        ]);
    });

    it('shares the namespace nodes of classes in the same namespace', () => {
        const namespace = (className: string): TestDefinition => ({
            type: TestType.namespace,
            id: 'namespace:App\\Tests',
            label: 'App\\Tests',
            classFQN: `App\\Tests\\${className}`,
            children: [exampleClass('App\\Tests', className)],
        });

        const [app] = buildTestHierarchy([namespace('FooTest'), namespace('BarTest')]);

        expect(app.children.map((node) => node.definition.id)).toEqual([
            'namespace:Tests (App\\Tests)',
        ]);
        expect(app.children[0].children.map((node) => node.definition.id)).toEqual([
            'App\\Tests\\FooTest',
            'App\\Tests\\BarTest',
        ]);
    });

    it('expands datasets into children that take over the group tags of their parents', () => {
        const tests: TestDefinition[] = [
            {
                type: TestType.namespace,
                id: 'namespace:App',
                label: 'App',
                classFQN: 'App\\DataTest',
                children: [
                    exampleClass('App', 'DataTest', {
                        annotations: { group: ['slow'] },
                        children: [
                            {
                                type: TestType.method,
                                id: 'App\\DataTest::test_add',
                                label: 'test_add',
                                className: 'DataTest',
                                classFQN: 'App\\DataTest',
                                methodName: 'test_add',
                                file: '/tmp/DataTest.php',
                                start: { line: 10, character: 0 },
                                end: { line: 20, character: 0 },
                                annotations: { dataset: ['data set "one"', 'data set "two"'] },
                            },
                        ],
                    }),
                ],
            },
        ];

        const [app] = buildTestHierarchy(tests);

        expect(shapeOf(app.children)).toEqual([
            {
                id: 'App\\DataTest',
                label: 'DataTest',
                sortText: 'App\\DataTest',
                canResolveChildren: true,
                tags: ['group:slow'],
                children: [
                    {
                        id: 'App\\DataTest::test_add',
                        label: 'test_add',
                        sortText: '00000',
                        canResolveChildren: false,
                        tags: ['group:slow'],
                        children: [
                            expect.objectContaining({
                                id: 'App\\DataTest::test_add with data set "one"',
                                sortText: '00000',
                                tags: ['group:slow'],
                            }),
                            expect.objectContaining({
                                id: 'App\\DataTest::test_add with data set "two"',
                                sortText: '00001',
                                tags: ['group:slow'],
                            }),
                        ],
                    },
                ],
            },
        ]);
    });

    describe('testsuites', () => {
        const unitClass: TestDefinition = {
            type: TestType.namespace,
            id: 'namespace:Tests\\Unit',
            label: 'Tests\\Unit',
            classFQN: 'Tests\\Unit\\ExampleTest',
            testsuite: 'Unit',
            children: [exampleClass('Tests\\Unit', 'ExampleTest', { testsuite: 'Unit' })],
        };

        const phpUnitXMLWith = (suites: string[]) =>
            new PHPUnitXML().load(
                `<?xml version="1.0" encoding="UTF-8"?>
<phpunit>
    <testsuites>
${suites.map((name) => `        <testsuite name="${name}"><directory>tests/${name}</directory></testsuite>`).join('\n')}
    </testsuites>
</phpunit>`,
                '/tmp',
            );

        it('puts the tests under their testsuite, without the namespace of its directory, when there are several', () => {
            expect(
                shapeOf(buildTestHierarchy([unitClass], phpUnitXMLWith(['Unit', 'Feature']))),
            ).toEqual([
                {
                    id: 'testsuite:Unit',
                    label: 'Unit',
                    sortText: 'testsuite:Unit',
                    canResolveChildren: true,
                    tags: [],
                    children: [
                        {
                            id: 'Tests\\Unit\\ExampleTest',
                            label: 'ExampleTest',
                            sortText: 'Tests\\Unit\\ExampleTest',
                            canResolveChildren: true,
                            tags: ['suite:Unit'],
                            children: [],
                        },
                    ],
                },
            ]);
        });

        it('adds no testsuite node when there is one', () => {
            const nodes = buildTestHierarchy([unitClass], phpUnitXMLWith(['Unit']));

            expect(nodes.map((node) => node.definition.id)).toEqual(['namespace:Tests']);
        });

        it('keeps the whole namespace of tests without a testsuite when there are several', () => {
            const { testsuite: _testsuite, ...withoutSuite } = unitClass;

            const nodes = buildTestHierarchy([withoutSuite], phpUnitXMLWith(['Unit', 'Feature']));

            expect(nodes.map((node) => node.definition.id)).toEqual(['namespace:Tests']);
        });
    });

    it('gives each test its own groups followed by the groups of its parents', () => {
        const tests: TestDefinition[] = [
            {
                type: TestType.namespace,
                id: 'namespace:App',
                label: 'App',
                classFQN: 'App\\GroupTest',
                children: [
                    exampleClass('App', 'GroupTest', {
                        annotations: { group: ['slow'] },
                        testsuite: 'Unit',
                        children: [
                            {
                                type: TestType.method,
                                id: 'App\\GroupTest::test_add',
                                label: 'test_add',
                                className: 'GroupTest',
                                classFQN: 'App\\GroupTest',
                                methodName: 'test_add',
                                file: '/tmp/GroupTest.php',
                                testsuite: 'Unit',
                                start: { line: 10, character: 0 },
                                end: { line: 20, character: 0 },
                                annotations: {
                                    group: ['fast', 'slow'],
                                    dataset: ['data set "one"'],
                                },
                            },
                        ],
                    }),
                ],
            },
        ];

        const groupsOf = (nodes: TestNode[]): unknown[] =>
            nodes.map((node) => [node.definition.id, node.groups, groupsOf(node.children)]);

        expect(groupsOf(buildTestHierarchy(tests))).toEqual([
            [
                'namespace:App',
                [],
                [
                    [
                        'App\\GroupTest',
                        ['slow'],
                        [
                            [
                                'App\\GroupTest::test_add',
                                ['fast', 'slow'],
                                [
                                    [
                                        'App\\GroupTest::test_add with data set "one"',
                                        ['fast', 'slow'],
                                        [],
                                    ],
                                ],
                            ],
                        ],
                    ],
                ],
            ],
        ]);
    });

    it('leaves out a definition that is no namespace, class, describe or method', () => {
        const dataset: TestDefinition = {
            type: TestType.dataset,
            id: 'App\\DataTest::test_add with data set "one"',
            label: 'with data set "one"',
            file: '/tmp/DataTest.php',
        };

        expect(buildTestHierarchy([dataset])).toEqual([]);
    });

    it('refuses a test without a file', () => {
        const { file: _file, ...withoutFile } = exampleClass('App', 'FileLessTest');
        const tests: TestDefinition[] = [
            {
                type: TestType.namespace,
                id: 'namespace:App',
                label: 'App',
                classFQN: 'App\\FileLessTest',
                children: [withoutFile],
            },
        ];

        expect(() => buildTestHierarchy(tests)).toThrow(
            'Test definition App\\FileLessTest has no file',
        );
    });
});
