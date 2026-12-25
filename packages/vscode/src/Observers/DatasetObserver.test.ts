import {
    ChainAstParser,
    PHPUnitXML,
    PhpParserAstParser,
    type TeamcityEvent,
    type TestDefinition,
    TestIndex,
    TestParser,
    type TestStarted,
    TestType,
    TreeSitterAstParser,
} from '@vscode-phpunit/phpunit';
import { generateXML, pestProject, phpUnitProject } from '@vscode-phpunit/phpunit/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { type TestController, type TestItem, tests } from 'vscode';
import { URI } from 'vscode-uri';
import { TestTree } from '../TestTree';
import { DatasetObserver } from './DatasetObserver';

const addNewDataset = (testIndex: TestIndex, testTree: TestTree, result: TestStarted) => {
    const added = testIndex.addDatasetChild(result);
    if (added) {
        testTree.addDataset(added.parentId, added.childDef);
    }
};

describe('DatasetObserver', () => {
    let ctrl: TestController;
    let observer: DatasetObserver;
    let parentItem: TestItem;
    let testTree: TestTree;
    let testIndex: TestIndex;
    let testItemById: Map<string, TestItem>;

    beforeEach(async () => {
        ctrl = tests.createTestController('phpunit', 'PHPUnit');

        const phpUnitXML = new PHPUnitXML();
        phpUnitXML.load(
            generateXML(`
                <testsuites>
                    <testsuite name="default">
                        <directory>tests</directory>
                    </testsuite>
                </testsuites>`),
            phpUnitProject('phpunit.xml'),
        );

        const astParser = new ChainAstParser([new TreeSitterAstParser(), new PhpParserAstParser()]);
        const testParser = new TestParser(phpUnitXML, astParser);
        testTree = new TestTree(ctrl, phpUnitXML);
        testIndex = new TestIndex(phpUnitXML, testParser);

        const assertionsTest = URI.file(phpUnitProject('tests/AssertionsTest.php'));
        testTree.show(assertionsTest, await testIndex.add(assertionsTest));

        const ns = ctrl.items.get('namespace:Tests') as TestItem;
        const classItem = ns.children.get('Assertions (Tests\\Assertions)') as TestItem;
        parentItem = classItem.children.get(
            'Assertions (Tests\\Assertions)::Addition provider',
        ) as TestItem;

        const queue = new Map<TestDefinition, TestItem>();
        queue.set(testTree.definitionOf(parentItem) as TestDefinition, parentItem);
        testItemById = new Map([...queue.values()].map((item) => [item.id, item]));
        observer = new DatasetObserver(testTree, testItemById);
    });

    it('should create child TestItem on testStarted with data set', () => {
        const result = {
            event: 'testStarted' as unknown as TeamcityEvent,
            id: parentItem.id,
            name: 'addition_provider with data set #0',
            flowId: 1,
        } as unknown as TestStarted;
        addNewDataset(testIndex, testTree, result);
        observer.testStarted(result);

        const childId = `${parentItem.id} with data set #0`;
        const child = parentItem.children.get(childId);
        expect(child).toBeDefined();
        expect(child?.label).toContain('with data set #0');

        const childDef = testTree.definitionOf(child as TestItem);
        expect(childDef).toBeDefined();
        expect(childDef?.type).toBe(TestType.dataset);

        expect(testItemById.has(childId)).toBe(true);
        expect(testItemById.get(childId)).toBe(child);
    });

    it('should create child TestItem for named data set', () => {
        const result = {
            event: 'testStarted' as unknown as TeamcityEvent,
            id: parentItem.id,
            name: 'addition_provider with data set "adding zeros"',
            flowId: 1,
        } as unknown as TestStarted;
        addNewDataset(testIndex, testTree, result);
        observer.testStarted(result);

        const childId = `${parentItem.id} with data set "adding zeros"`;
        const child = parentItem.children.get(childId);
        expect(child).toBeDefined();
    });

    it('should not create child for non-dataset results', () => {
        const sizeBefore = parentItem.children.size;

        const result = {
            event: 'testStarted' as unknown as TeamcityEvent,
            id: parentItem.id,
            name: 'addition_provider',
            flowId: 1,
        } as unknown as TestStarted;
        addNewDataset(testIndex, testTree, result);
        observer.testStarted(result);

        expect(parentItem.children.size).toBe(sizeBefore);
    });

    it('should reuse existing child on repeated runs', () => {
        const result = {
            event: 'testStarted' as unknown as TeamcityEvent,
            id: parentItem.id,
            name: 'addition_provider with data set #0',
            flowId: 1,
        } as unknown as TestStarted;

        addNewDataset(testIndex, testTree, result);
        observer.testStarted(result);
        const child1 = parentItem.children.get(`${parentItem.id} with data set #0`);

        addNewDataset(testIndex, testTree, result);
        observer.testStarted(result);
        const child2 = parentItem.children.get(`${parentItem.id} with data set #0`);

        expect(child1).toBe(child2);
    });

    it('should skip when dataset child item already exists in testItemById', () => {
        const childId = `${parentItem.id} with data set #0`;
        const childItem = ctrl.createTestItem(childId, 'with data set #0');
        parentItem.children.add(childItem);
        testItemById.set(childId, childItem);

        const sizeBefore = testItemById.size;
        const result = {
            event: 'testStarted' as unknown as TeamcityEvent,
            id: childId,
            name: 'addition_provider with data set #0',
            flowId: 1,
        } as unknown as TestStarted;
        addNewDataset(testIndex, testTree, result);
        observer.testStarted(result);

        expect(testItemById.size).toBe(sizeBefore);
    });
});

describe('DatasetObserver (Pest)', () => {
    let ctrl: TestController;
    let observer: DatasetObserver;
    let parentItem: TestItem;
    let testTree: TestTree;
    let testIndex: TestIndex;
    let testItemById: Map<string, TestItem>;

    beforeEach(async () => {
        ctrl = tests.createTestController('phpunit', 'PHPUnit');

        const phpUnitXML = new PHPUnitXML();
        phpUnitXML.load(
            generateXML(`
                <testsuites>
                    <testsuite name="Unit">
                        <directory>tests/Unit</directory>
                    </testsuite>
                </testsuites>`),
            pestProject('phpunit.xml'),
        );

        const astParser = new ChainAstParser([new TreeSitterAstParser(), new PhpParserAstParser()]);
        const testParser = new TestParser(phpUnitXML, astParser);
        testTree = new TestTree(ctrl, phpUnitXML);
        testIndex = new TestIndex(phpUnitXML, testParser);

        const unitExample = URI.file(pestProject('tests/Unit/ExampleTest.php'));
        testTree.show(unitExample, await testIndex.add(unitExample));

        const ns = ctrl.items.get('namespace:Tests') as TestItem;
        const unitNs = ns.children.get('namespace:Unit (Tests\\Unit)') as TestItem;
        const cls = unitNs.children.get('Tests\\Unit\\ExampleTest') as TestItem;
        parentItem = cls.children.get(
            "tests/Unit/ExampleTest.php::it has user's email",
        ) as TestItem;

        const queue = new Map<TestDefinition, TestItem>();
        queue.set(testTree.definitionOf(parentItem) as TestDefinition, parentItem);
        testItemById = new Map([...queue.values()].map((item) => [item.id, item]));
        observer = new DatasetObserver(testTree, testItemById);
    });

    it('should create dataset child with correct id and label', () => {
        const result = {
            event: 'testStarted' as unknown as TeamcityEvent,
            id: parentItem.id,
            name: `it has user's email with data set "('enunomaduro@gmail.com')"`,
            flowId: 1,
        } as unknown as TestStarted;
        addNewDataset(testIndex, testTree, result);
        observer.testStarted(result);

        const childId =
            `tests/Unit/ExampleTest.php::it has user's email` +
            ` with data set "('enunomaduro@gmail.com')"`;
        const child = parentItem.children.get(childId);
        expect(child).toBeDefined();
        expect(child?.id).toBe(childId);
        expect(child?.label).toContain("with ('enunomaduro@gmail.com')");

        const childDef = testTree.definitionOf(child as TestItem);
        expect(childDef).toBeDefined();
        expect(childDef?.type).toBe(TestType.dataset);
        expect(childDef?.id).toBe(childId);
        expect(childDef?.label).toBe("with ('enunomaduro@gmail.com')");

        expect(testItemById.has(childId)).toBe(true);
    });
});
