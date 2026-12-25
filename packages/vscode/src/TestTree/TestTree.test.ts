import {
    ChainAstParser,
    PHPUnitXML,
    PhpParserAstParser,
    TeamcityEvent,
    TestIndex,
    TestParser,
    type TestStarted,
    TestType,
    TreeSitterAstParser,
} from '@vscode-phpunit/phpunit';
import { generateXML, phpUnitProject } from '@vscode-phpunit/phpunit/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    RelativePattern,
    type TestController,
    type TestItem,
    TestRunRequest,
    tests,
    Uri,
    workspace,
} from 'vscode';
import { URI } from 'vscode-uri';
import { collectIds, filesOf, toTree } from '../../test-support/testItems';
import { icon } from './ItemBuilder';
import { TestTree } from './TestTree';

describe('TestTree', () => {
    const root = phpUnitProject('');
    const workspaceFolder = { index: 0, name: 'phpunit', uri: Uri.file(root) };
    let ctrl: TestController;

    const givenTestTree = (text: string, configurationFile = phpUnitProject('phpunit.xml')) => {
        const phpUnitXML = new PHPUnitXML();
        phpUnitXML.load(generateXML(text), configurationFile);

        const astParser = new ChainAstParser([new TreeSitterAstParser(), new PhpParserAstParser()]);
        const testParser = new TestParser(phpUnitXML, astParser);

        return {
            testTree: new TestTree(ctrl, phpUnitXML),
            testIndex: new TestIndex(phpUnitXML, testParser),
        };
    };

    beforeEach(() => {
        ctrl = tests.createTestController('phpunit', 'PHPUnit');
        vi.clearAllMocks();
    });

    describe('tree structure', () => {
        describe('single testsuite', () => {
            it('re-parse replaces children, not accumulates', async () => {
                const { testTree, testIndex } = givenTestTree(`
                    <testsuites>
                        <testsuite name="default">
                            <directory>tests</directory>
                        </testsuite>
                    </testsuites>`);

                const assertionsTest = URI.file(phpUnitProject('tests/AssertionsTest.php'));
                testTree.show(assertionsTest, await testIndex.add(assertionsTest));
                testTree.show(assertionsTest, await testIndex.update(assertionsTest));

                const ns = ctrl.items.get('namespace:Tests') as TestItem;
                expect(ns).toBeDefined();
                const classIds = collectIds(ns.children).filter((id) =>
                    id.startsWith('Assertions'),
                );
                expect(classIds).toEqual(['Assertions (Tests\\Assertions)']);
            });

            it('with folder root (multi-workspace)', async () => {
                const { testTree, testIndex } = givenTestTree(`
                    <testsuites>
                        <testsuite name="default">
                            <directory>tests</directory>
                        </testsuite>
                    </testsuites>`);

                const folderItem = testTree.createFolderRoot(workspaceFolder);
                ctrl.items.add(folderItem);

                const assertionsTest = URI.file(phpUnitProject('tests/AssertionsTest.php'));
                testTree.show(assertionsTest, await testIndex.add(assertionsTest));

                expect(toTree(ctrl.items)).toEqual([
                    {
                        id: `folder:${workspaceFolder.uri.toString()}`,
                        label: `${icon(TestType.workspace)} ${workspaceFolder.name}`,
                        children: [
                            expect.objectContaining({
                                id: 'namespace:Tests',
                                children: [
                                    expect.objectContaining({
                                        id: 'Assertions (Tests\\Assertions)',
                                    }),
                                ],
                            }),
                        ],
                    },
                ]);
            });
        });

        describe('multi-testsuite', () => {
            it('update keeps the tree of the other testsuite intact', async () => {
                const { testTree, testIndex } = givenTestTree(`
                    <testsuites>
                        <testsuite name="Unit">
                            <directory>tests/Unit</directory>
                        </testsuite>
                        <testsuite name="Feature">
                            <directory>tests/Feature</directory>
                        </testsuite>
                    </testsuites>`);

                const featureExample = URI.file(phpUnitProject('tests/Feature/ExampleTest.php'));
                testTree.show(featureExample, await testIndex.add(featureExample));
                const unitExample = URI.file(phpUnitProject('tests/Unit/ExampleTest.php'));
                testTree.show(unitExample, await testIndex.add(unitExample));

                testTree.show(unitExample, await testIndex.update(unitExample));

                expect(collectIds(ctrl.items)).toEqual(['testsuite:Feature', 'testsuite:Unit']);

                const featureSuite = ctrl.items.get('testsuite:Feature') as TestItem;
                expect(
                    featureSuite.children.get('Example (Tests\\Feature\\Example)'),
                ).toBeDefined();
            });

            it('remove cleans up empty parents', async () => {
                const { testTree, testIndex } = givenTestTree(`
                    <testsuites>
                        <testsuite name="Unit">
                            <directory>tests/Unit</directory>
                        </testsuite>
                        <testsuite name="Feature">
                            <directory>tests/Feature</directory>
                        </testsuite>
                    </testsuites>`);

                const featureExample = URI.file(phpUnitProject('tests/Feature/ExampleTest.php'));
                testTree.show(featureExample, await testIndex.add(featureExample));
                const unitExample = URI.file(phpUnitProject('tests/Unit/ExampleTest.php'));
                testTree.show(unitExample, await testIndex.add(unitExample));

                testTree.show(unitExample, await testIndex.remove(unitExample));
                expect(collectIds(ctrl.items)).toEqual(['testsuite:Feature']);

                expect(
                    ctrl.items
                        .get('testsuite:Feature')
                        ?.children.get('Example (Tests\\Feature\\Example)'),
                ).toBeDefined();
            });

            it('full lifecycle: scrambled add → update → remove', async () => {
                const { testTree, testIndex } = givenTestTree(`
                    <testsuites>
                        <testsuite name="Unit">
                            <directory>tests/Unit</directory>
                        </testsuite>
                        <testsuite name="Feature">
                            <directory>tests/Feature</directory>
                        </testsuite>
                    </testsuites>`);

                const unitExample = URI.file(phpUnitProject('tests/Unit/ExampleTest.php'));
                const unitSubFolder = URI.file(
                    phpUnitProject('tests/Unit/SubFolder/ExampleTest.php'),
                );
                const featureExample = URI.file(phpUnitProject('tests/Feature/ExampleTest.php'));
                const featureSubFolder = URI.file(
                    phpUnitProject('tests/Feature/SubFolder/ExampleTest.php'),
                );

                testTree.show(featureSubFolder, await testIndex.add(featureSubFolder));
                testTree.show(unitExample, await testIndex.add(unitExample));
                testTree.show(featureExample, await testIndex.add(featureExample));
                testTree.show(unitSubFolder, await testIndex.add(unitSubFolder));

                expect(collectIds(ctrl.items)).toEqual(['testsuite:Feature', 'testsuite:Unit']);
                expect(
                    ctrl.items.get('testsuite:Unit')?.children.get('namespace:Tests'),
                ).toBeUndefined();
                expect(
                    ctrl.items.get('testsuite:Feature')?.children.get('namespace:Tests'),
                ).toBeUndefined();

                testTree.show(unitExample, await testIndex.update(unitExample));
                expect(collectIds(ctrl.items)).toEqual(['testsuite:Feature', 'testsuite:Unit']);
                expect(ctrl.items.get('testsuite:Feature')?.children.size).toBe(2);

                testTree.show(featureExample, await testIndex.remove(featureExample));
                expect(collectIds(ctrl.items)).toEqual(['testsuite:Feature', 'testsuite:Unit']);

                testTree.show(featureSubFolder, await testIndex.remove(featureSubFolder));
                expect(collectIds(ctrl.items)).toEqual(['testsuite:Unit']);
            });
        });

        it('remove of a folder removes all tests under that folder', async () => {
            const { testTree, testIndex } = givenTestTree(`
                <testsuites>
                    <testsuite name="Unit">
                        <directory>tests/Unit</directory>
                    </testsuite>
                    <testsuite name="Feature">
                        <directory>tests/Feature</directory>
                    </testsuite>
                </testsuites>`);

            const unitExample = URI.file(phpUnitProject('tests/Unit/ExampleTest.php'));
            testTree.show(unitExample, await testIndex.add(unitExample));
            const unitSubFolder = URI.file(phpUnitProject('tests/Unit/SubFolder/ExampleTest.php'));
            testTree.show(unitSubFolder, await testIndex.add(unitSubFolder));
            const featureExample = URI.file(phpUnitProject('tests/Feature/ExampleTest.php'));
            testTree.show(featureExample, await testIndex.add(featureExample));

            expect(collectIds(ctrl.items)).toEqual(['testsuite:Feature', 'testsuite:Unit']);

            const unitFolder = URI.file(phpUnitProject('tests/Unit'));
            testTree.show(unitFolder, await testIndex.remove(unitFolder));

            expect(collectIds(ctrl.items)).toEqual(['testsuite:Feature']);
        });

        it('file outside all testsuite directories should not appear in tree', async () => {
            const { testTree, testIndex } = givenTestTree(`
                <testsuites>
                    <testsuite name="Unit">
                        <directory>tests/Unit</directory>
                    </testsuite>
                    <testsuite name="Feature">
                        <directory>tests/Feature</directory>
                    </testsuite>
                </testsuites>`);

            const unitExample = URI.file(phpUnitProject('tests/Unit/ExampleTest.php'));
            testTree.show(unitExample, await testIndex.add(unitExample));
            const featureExample = URI.file(phpUnitProject('tests/Feature/ExampleTest.php'));
            testTree.show(featureExample, await testIndex.add(featureExample));
            const assertionsTest = URI.file(phpUnitProject('tests/AssertionsTest.php'));
            testTree.show(assertionsTest, await testIndex.add(assertionsTest));

            expect(collectIds(ctrl.items)).toEqual(['testsuite:Feature', 'testsuite:Unit']);
            expect(ctrl.items.get('namespace:Tests')).toBeUndefined();
        });
    });

    describe('addDatasetChild', () => {
        const makeTestStarted = (id: string, name: string): TestStarted =>
            ({
                event: TeamcityEvent.testStarted,
                name,
                id,
                flowId: 1,
            }) as unknown as TestStarted;

        it('creates dataset child with correct TestDefinition in index', async () => {
            const { testTree, testIndex } = givenTestTree(`
                <testsuites>
                    <testsuite name="default">
                        <directory>tests</directory>
                    </testsuite>
                </testsuites>`);

            const assertionsTest = URI.file(phpUnitProject('tests/AssertionsTest.php'));
            testTree.show(assertionsTest, await testIndex.add(assertionsTest));

            const ns = ctrl.items.get('namespace:Tests') as TestItem;
            const classItem = ns.children.get('Assertions (Tests\\Assertions)') as TestItem;
            const methodItem = classItem.children.get(
                'Assertions (Tests\\Assertions)::Addition provider',
            ) as TestItem;
            expect(methodItem).toBeDefined();

            const added = testIndex.addDatasetChild(
                makeTestStarted(methodItem.id, 'addition_provider with data set #0'),
            );
            const childItem = added && testTree.addDataset(added.parentId, added.childDef);
            expect(childItem).toBeDefined();

            expect(methodItem.children.get(childItem?.id ?? '')).toBe(childItem);

            const storedDef = testTree.definitionOf(childItem as TestItem);
            expect(storedDef).toBeDefined();
            expect(storedDef?.type).toBe(TestType.dataset);

            expect(childItem?.id).toContain('with data set #0');
        });

        it('skips on repeated calls when child already exists', async () => {
            const { testTree, testIndex } = givenTestTree(`
                <testsuites>
                    <testsuite name="default">
                        <directory>tests</directory>
                    </testsuite>
                </testsuites>`);

            const assertionsTest = URI.file(phpUnitProject('tests/AssertionsTest.php'));
            testTree.show(assertionsTest, await testIndex.add(assertionsTest));

            const ns = ctrl.items.get('namespace:Tests') as TestItem;
            const classItem = ns.children.get('Assertions (Tests\\Assertions)') as TestItem;
            const methodItem = classItem.children.get(
                'Assertions (Tests\\Assertions)::Addition provider',
            ) as TestItem;

            const result = makeTestStarted(methodItem.id, 'addition_provider with data set #0');
            const added1 = testIndex.addDatasetChild(result);
            const child1 = added1 && testTree.addDataset(added1.parentId, added1.childDef);
            expect(child1).toBeDefined();

            const added2 = testIndex.addDatasetChild(result);
            const child2 = added2 && testTree.addDataset(added2.parentId, added2.childDef);
            expect(child2).toBeUndefined();

            expect(methodItem.children.get(child1?.id ?? '')).toBe(child1);
        });
    });

    describe('index operations', () => {
        it('find groups and tests by group', async () => {
            const { testTree, testIndex } = givenTestTree(`
                <testsuites>
                    <testsuite name="default">
                        <directory>tests</directory>
                    </testsuite>
                </testsuites>`);

            const assertionsTest = URI.file(phpUnitProject('tests/AssertionsTest.php'));
            testTree.show(assertionsTest, await testIndex.add(assertionsTest));
            const attributeTest = URI.file(phpUnitProject('tests/AttributeTest.php'));
            testTree.show(attributeTest, await testIndex.add(attributeTest));

            expect(testTree.groups()).toEqual(['integration']);
            expect(testTree.itemsInGroup('integration')).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({
                        id: 'Assertions (Tests\\Assertions)::Passed',
                    }),
                    expect.objectContaining({
                        id: 'Attribute (Tests\\Attribute)::Hi',
                    }),
                ]),
            );
        });

        it('itemsOf should return matching items by id lookup', async () => {
            const { testTree, testIndex } = givenTestTree(`
                <testsuites>
                    <testsuite name="default">
                        <directory>tests</directory>
                    </testsuite>
                </testsuites>`);

            const assertionsTest = URI.file(phpUnitProject('tests/AssertionsTest.php'));
            testTree.show(assertionsTest, await testIndex.add(assertionsTest));

            const testItem = {
                id: 'Assertions (Tests\\Assertions)::Passed',
            } as import('vscode').TestItem;
            const request = new TestRunRequest([testItem]);
            const result = testTree.itemsOf(request);

            expect(result).toHaveLength(1);
            expect(result?.[0].id).toBe('Assertions (Tests\\Assertions)::Passed');
        });

        it('itemsOf should return undefined for no match', async () => {
            const { testTree, testIndex } = givenTestTree(`
                <testsuites>
                    <testsuite name="default">
                        <directory>tests</directory>
                    </testsuite>
                </testsuites>`);

            const assertionsTest = URI.file(phpUnitProject('tests/AssertionsTest.php'));
            testTree.show(assertionsTest, await testIndex.add(assertionsTest));

            const request = new TestRunRequest([
                { id: 'nonexistent' } as import('vscode').TestItem,
            ]);
            expect(testTree.itemsOf(request)).toBeUndefined();
        });

        it('itemsOf should return undefined when no request', () => {
            const { testTree } = givenTestTree(`
                <testsuites>
                    <testsuite name="default">
                        <directory>tests</directory>
                    </testsuite>
                </testsuites>`);

            expect(testTree.itemsOf(undefined)).toBeUndefined();
            expect(testTree.itemsOf(new TestRunRequest(undefined))).toBeUndefined();
        });

        it('group index should update when tests are re-parsed', async () => {
            const { testTree, testIndex } = givenTestTree(`
                <testsuites>
                    <testsuite name="default">
                        <directory>tests</directory>
                    </testsuite>
                </testsuites>`);

            const attributeTest = URI.file(phpUnitProject('tests/AttributeTest.php'));
            testTree.show(attributeTest, await testIndex.add(attributeTest));
            expect(testTree.groups()).toEqual(['integration']);

            testTree.show(attributeTest, await testIndex.add(attributeTest));
            expect(testTree.groups()).toEqual(['integration']);
        });

        it('group index should be empty after clear', async () => {
            const { testTree, testIndex } = givenTestTree(`
                <testsuites>
                    <testsuite name="default">
                        <directory>tests</directory>
                    </testsuite>
                </testsuites>`);

            const attributeTest = URI.file(phpUnitProject('tests/AttributeTest.php'));
            testTree.show(attributeTest, await testIndex.add(attributeTest));
            expect(testTree.groups()).toEqual(['integration']);

            testTree.clear();
            expect(testTree.groups()).toEqual([]);
        });

        it('workspace folder definition should survive clear', async () => {
            const { testTree, testIndex } = givenTestTree(`
                <testsuites>
                    <testsuite name="default">
                        <directory>tests</directory>
                    </testsuite>
                </testsuites>`);

            const folderItem = testTree.createFolderRoot(workspaceFolder);
            ctrl.items.add(folderItem);

            const assertionsTest = URI.file(phpUnitProject('tests/AssertionsTest.php'));
            testTree.show(assertionsTest, await testIndex.add(assertionsTest));

            expect(testTree.definitionOf(folderItem)).toBeDefined();
            expect(testTree.definitionOf(folderItem)?.type).toBe(TestType.workspace);

            testTree.clear();

            expect(testTree.definitionOf(folderItem)).toBeDefined();
            expect(testTree.definitionOf(folderItem)?.type).toBe(TestType.workspace);
        });

        it('remove should clean up index', async () => {
            const { testTree, testIndex } = givenTestTree(`
                <testsuites>
                    <testsuite name="default">
                        <directory>tests</directory>
                    </testsuite>
                </testsuites>`);

            const file = URI.file(phpUnitProject('tests/AssertionsTest.php'));
            testTree.show(file, await testIndex.add(file));

            const itemsBefore = testTree.itemsInFile(file);
            expect(itemsBefore.length).toBeGreaterThan(0);
            expect(testTree.definitionOf(itemsBefore[0])).toBeDefined();

            testTree.show(file, await testIndex.remove(file));

            expect(testTree.itemsInFile(file)).toEqual([]);
        });

        it('update in multi-testsuite keeps index for both suites', async () => {
            const { testTree, testIndex } = givenTestTree(`
                <testsuites>
                    <testsuite name="Unit">
                        <directory>tests/Unit</directory>
                    </testsuite>
                    <testsuite name="Feature">
                        <directory>tests/Feature</directory>
                    </testsuite>
                </testsuites>`);

            const featureExample = URI.file(phpUnitProject('tests/Feature/ExampleTest.php'));
            testTree.show(featureExample, await testIndex.add(featureExample));
            const unitExample = URI.file(phpUnitProject('tests/Unit/ExampleTest.php'));
            testTree.show(unitExample, await testIndex.add(unitExample));

            testTree.show(unitExample, await testIndex.update(unitExample));

            expect(
                testTree.definitionOf(ctrl.items.get('testsuite:Unit') as TestItem),
            ).toBeDefined();
            expect(
                testTree.definitionOf(ctrl.items.get('testsuite:Feature') as TestItem),
            ).toBeDefined();
        });

        it('multi-testsuite — all fixture files discovered', async () => {
            const { testTree, testIndex } = givenTestTree(`
                <testsuites>
                    <testsuite name="Feature">
                        <directory>tests/Feature</directory>
                    </testsuite>
                    <testsuite name="Unit">
                        <directory>tests/Unit</directory>
                    </testsuite>
                </testsuites>`);
            const includes: string[] = ['**/*.php'];
            const excludes: string[] = ['**/.git/**', '**/node_modules/**', '**/vendor/**'];

            const includePattern = new RelativePattern(workspaceFolder, `{${includes.join(',')}}`);
            const excludePattern = new RelativePattern(workspaceFolder, `{${excludes.join(',')}}`);
            const files = await workspace.findFiles(includePattern, excludePattern);

            for (const file of files) {
                testTree.show(file, await testIndex.add(file));
            }

            for (const [, item] of ctrl.items) {
                expect(item.id).toMatch(/^testsuite:/);
            }
        });

        it('clear should remove testsuite and namespace nodes from tree (#390)', async () => {
            const { testTree, testIndex } = givenTestTree(`
                <testsuites>
                    <testsuite name="Unit">
                        <directory>tests/Unit</directory>
                    </testsuite>
                    <testsuite name="Feature">
                        <directory>tests/Feature</directory>
                    </testsuite>
                </testsuites>`);

            const unitExample = URI.file(phpUnitProject('tests/Unit/ExampleTest.php'));
            testTree.show(unitExample, await testIndex.add(unitExample));
            const featureExample = URI.file(phpUnitProject('tests/Feature/ExampleTest.php'));
            testTree.show(featureExample, await testIndex.add(featureExample));

            expect(ctrl.items.size).toBeGreaterThan(0);

            testTree.clear();

            expect(ctrl.items.size).toBe(0);
        });

        it('add test — all fixture files discovered', async () => {
            const { testTree, testIndex } = givenTestTree(`
                <testsuites>
                    <testsuite name="default">
                        <directory>tests</directory>
                    </testsuite>
                </testsuites>`);
            const includes: string[] = ['**/*.php'];
            const excludes: string[] = ['**/.git/**', '**/node_modules/**', '**/vendor/**'];

            const includePattern = new RelativePattern(workspaceFolder, `{${includes.join(',')}}`);
            const excludePattern = new RelativePattern(workspaceFolder, `{${excludes.join(',')}}`);
            const files = await workspace.findFiles(includePattern, excludePattern);

            for (const file of files) {
                testTree.show(file, await testIndex.add(file));
            }

            const skips = [
                'phpunit-stub/src/',
                'phpunit-stub\\src\\',
                '/AbstractTest.php',
                '\\AbstractTest.php',
                '/Concerns/SharedTests.php',
                '\\Concerns\\SharedTests.php',
                '/support/RequiredTrait.php',
                '\\support\\RequiredTrait.php',
                '/tests/WithoutSuffixCase.php',
                '\\tests\\WithoutSuffixCase.php',
                '/tests/VendorBaseTestCase.php',
                '\\tests\\VendorBaseTestCase.php',
            ];
            const expectedFiles = files
                .filter((file) => !skips.some((skip) => file.fsPath.includes(skip)))
                .map((file) => file.fsPath)
                .sort();

            const actualFiles = filesOf(ctrl.items).sort();

            expect(actualFiles).toEqual(expectedFiles);
        });
    });
});
