import type {
    TeamcityEvent,
    TestDefinition,
    TestFailed,
    TestFinished,
    TestStarted,
    TestSuiteFinished,
    TestSuiteStarted,
} from '@vscode-phpunit/phpunit';
import {
    AliasMap,
    finalizeResult,
    RemotePathMapper,
    TestOutputParser,
    TestType,
} from '@vscode-phpunit/phpunit';
import { phpUnitProjectWin } from '@vscode-phpunit/phpunit/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    type TestController,
    type TestItem,
    TestMessage,
    type TestRun,
    TestRunRequest,
    tests,
    Uri,
} from 'vscode';
import { TestResultObserver } from './TestResultObserver';

function createTestFailed(overrides: Partial<TestFailed> = {}): TestFailed {
    return {
        event: 'testFailed' as unknown as TeamcityEvent,
        id: 'Tests\\ExampleTest::test_example',
        flowId: 1,
        name: 'test_example',
        file: '/project/tests/ExampleTest.php',
        locationHint: 'php_qn:///project/tests/ExampleTest.php::Tests\\ExampleTest::test_example',
        message: 'Failed asserting that false is true.',
        details: [],
        category: 'failure',
        stackTrace: [],
        duration: 0.1,
        ...overrides,
    };
}

function buildTestItemById(items: TestItem[]): AliasMap<TestItem> {
    return new AliasMap(items.map((item) => [item.id, item]));
}

function createTestDefinition(overrides: Partial<TestDefinition> = {}): TestDefinition {
    return {
        type: TestType.method,
        id: 'Tests\\ExampleTest::test_example',
        label: 'test_example',
        ...overrides,
    };
}

function setupAssertionsFlow(
    ctrl: TestController,
    queue: Map<TestDefinition, TestItem>,
    testRun: TestRun,
    flowId: number,
    testName: string,
) {
    const parser = new TestOutputParser();
    const file = phpUnitProjectWin('tests/AssertionsTest.php');

    const suiteStarted = parser.parse(
        `##teamcity[testSuiteStarted name='Recca0120\\VSCode\\Tests\\AssertionsTest' locationHint='php_qn://${file}::\\Recca0120\\VSCode\\Tests\\AssertionsTest' flowId='${flowId}']`,
    ) as TestSuiteStarted;
    const childStarted = parser.parse(
        `##teamcity[testStarted name='${testName}' locationHint='php_qn://${file}::\\Recca0120\\VSCode\\Tests\\AssertionsTest::${testName}' flowId='${flowId}']`,
    ) as TestStarted;

    const suiteItem = ctrl.createTestItem(suiteStarted.id, 'AssertionsTest', Uri.file(file));
    const childItem = ctrl.createTestItem(childStarted.id, testName, Uri.file(file));
    suiteItem.children.add(childItem);

    const obs = new TestResultObserver(queue, testRun, buildTestItemById([suiteItem, childItem]));

    obs.testSuiteStarted(suiteStarted);
    obs.testStarted(childStarted);

    const finishSuite = () =>
        obs.testSuiteFinished(
            parser.parse(
                `##teamcity[testSuiteFinished name='Recca0120\\VSCode\\Tests\\AssertionsTest' flowId='${flowId}']`,
            ) as TestSuiteFinished,
        );

    return { parser, obs, suiteItem, childItem, flowId, testName, finishSuite };
}

describe('TestResultObserver', () => {
    let ctrl: TestController;
    let queue: Map<TestDefinition, TestItem>;
    let testRun: TestRun;
    let observer: TestResultObserver;
    let testItem: TestItem;

    beforeEach(() => {
        ctrl = tests.createTestController('phpunit', 'PHPUnit');
        testRun = ctrl.createTestRun(new TestRunRequest());
        testItem = ctrl.createTestItem(
            'Tests\\ExampleTest::test_example',
            'test_example',
            Uri.file('/project/tests/ExampleTest.php'),
        );
        queue = new Map();
        queue.set({} as TestDefinition, testItem);
        const testItemById = buildTestItemById([testItem]);
        observer = new TestResultObserver(queue, testRun, testItemById);
    });

    it('abort skips only tests that have not reported a result', () => {
        const pendingItem = ctrl.createTestItem(
            'Tests\\ExampleTest::test_pending',
            'test_pending',
            Uri.file('/project/tests/ExampleTest.php'),
        );
        const localQueue = new Map<TestDefinition, TestItem>([
            [createTestDefinition(), testItem],
            [createTestDefinition({ id: 'Tests\\ExampleTest::test_pending' }), pendingItem],
        ]);
        const obs = new TestResultObserver(
            localQueue,
            testRun,
            buildTestItemById([testItem, pendingItem]),
        );
        obs.testFinished({
            event: 'testFinished' as unknown as TeamcityEvent,
            id: 'Tests\\ExampleTest::test_example',
            flowId: 1,
            name: 'test_example',
            file: '/project/tests/ExampleTest.php',
            locationHint: '',
            duration: 1,
        } as TestFinished);

        obs.abort();

        expect(testRun.skipped).toHaveBeenCalledWith(pendingItem);
        expect(testRun.skipped).not.toHaveBeenCalledWith(testItem);
    });

    it('should use TestMessage.diff when expected and actual are present', () => {
        const diffSpy = vi.spyOn(TestMessage, 'diff');

        observer.testFailed(
            createTestFailed({
                expected: 'true',
                actual: 'false',
                type: 'comparisonFailure',
            }),
        );

        expect(diffSpy).toHaveBeenCalledWith(
            'Failed asserting that false is true.',
            'true',
            'false',
        );
        diffSpy.mockRestore();
    });

    it('should skip dataset results when no matching item exists', () => {
        observer.testStarted({
            event: 'testStarted' as unknown as TeamcityEvent,
            id: 'Tests\\ExampleTest::test_example with data set #0',
            name: 'test_example with data set #0',
            flowId: 1,
        } as never);

        expect(testRun.started).not.toHaveBeenCalled();
    });

    it('should match dataset result when dataset child item exists in shared map', () => {
        const datasetItem = ctrl.createTestItem(
            'Tests\\ExampleTest::test_example with data set #0',
            'with data set #0',
            Uri.file('/project/tests/ExampleTest.php'),
        );
        const testItemById = buildTestItemById([testItem, datasetItem]);
        const datasetObserver = new TestResultObserver(queue, testRun, testItemById);

        datasetObserver.testStarted({
            event: 'testStarted' as unknown as TeamcityEvent,
            id: 'Tests\\ExampleTest::test_example with data set #0',
            name: 'test_example with data set #0',
            flowId: 1,
        } as never);

        expect(testRun.started).toHaveBeenCalledWith(datasetItem);
    });

    it('should match dataset child added dynamically by DatasetObserver', () => {
        const testItemById = buildTestItemById([testItem]);
        const dynamicObserver = new TestResultObserver(queue, testRun, testItemById);

        const datasetItem = ctrl.createTestItem(
            'Tests\\ExampleTest::test_example with data set #0',
            'with data set #0',
            Uri.file('/project/tests/ExampleTest.php'),
        );
        testItemById.set(datasetItem.id, datasetItem);

        dynamicObserver.testStarted({
            event: 'testStarted' as unknown as TeamcityEvent,
            id: 'Tests\\ExampleTest::test_example with data set #0',
            name: 'test_example with data set #0',
            flowId: 1,
        } as never);

        expect(testRun.started).toHaveBeenCalledWith(datasetItem);
    });

    it('should pass duration to testRun.passed', () => {
        observer.testFinished({
            event: 'testFinished' as unknown as TeamcityEvent,
            id: 'Tests\\ExampleTest::test_example',
            flowId: 1,
            name: 'test_example',
            file: '/project/tests/ExampleTest.php',
            locationHint: '',
            duration: 42,
        } as TestFinished);

        expect(testRun.passed).toHaveBeenCalledWith(testItem, 42);
    });

    it('should use 0-based line in message location', () => {
        observer.testFailed(
            createTestFailed({
                details: [
                    { file: '/project/tests/ExampleTest.php', line: 10 },
                    { file: '/project/tests/ExampleTest.php', line: 20 },
                ],
                location: { file: '/project/tests/ExampleTest.php', line: 10 },
                stackTrace: [{ file: '/project/tests/ExampleTest.php', line: 20 }],
            }),
        );

        const failedCall = (testRun.failed as ReturnType<typeof vi.fn>).mock.calls[0];
        const message = failedCall[1];

        expect(message.location.range.start.line).toBe(9);
    });

    it('points the message location to the file declaring an inherited test method', () => {
        observer.testFailed(
            createTestFailed({
                file: '/project/tests/TestCase.php',
                locationHint:
                    'php_qn:///project/tests/TestCase.php::\\Tests\\ExampleTest::test_example',
                details: [{ file: '/project/tests/TestCase.php', line: 7 }],
                location: { file: '/project/tests/TestCase.php', line: 7 },
                stackTrace: [],
            }),
        );

        const message = (testRun.failed as ReturnType<typeof vi.fn>).mock.calls[0][1];

        expect(message.location.uri.fsPath).toBe(Uri.file('/project/tests/TestCase.php').fsPath);
        expect(message.location.range.start.line).toBe(6);
    });

    it('should use 0-based line in stackTrace position', () => {
        observer.testFailed(
            createTestFailed({
                details: [
                    { file: '/project/tests/ExampleTest.php', line: 10 },
                    { file: '/project/tests/ExampleTest.php', line: 20 },
                ],
                location: { file: '/project/tests/ExampleTest.php', line: 10 },
                stackTrace: [{ file: '/project/tests/ExampleTest.php', line: 20 }],
            }),
        );

        const failedCall = (testRun.failed as ReturnType<typeof vi.fn>).mock.calls[0];
        const message = failedCall[1];

        expect(message.stackTrace).toHaveLength(1);
        expect(message.stackTrace[0].position.line).toBe(19);
    });

    it('should keep cross-file stackTrace frame when arch() test fails on a different file', () => {
        observer.testFailed(
            createTestFailed({
                file: '/project/tests/Unit/ArchTest.php',
                details: [{ file: '/project/src/Calculator.php', line: 7 }],
                stackTrace: [{ file: '/project/src/Calculator.php', line: 7 }],
            }),
        );

        const failedCall = (testRun.failed as ReturnType<typeof vi.fn>).mock.calls[0];
        const message = failedCall[1];

        expect(message.stackTrace).toHaveLength(1);
        expect(message.stackTrace[0].uri.fsPath).toBe(
            Uri.file('/project/src/Calculator.php').fsPath,
        );
        expect(message.stackTrace[0].position.line).toBe(6);
    });

    it('should not set location when result.file is undefined', () => {
        observer.testFailed(
            createTestFailed({
                file: undefined as unknown as string,
                details: [{ file: '/project/tests/ExampleTest.php', line: 10 }],
            }),
        );

        const failedCall = (testRun.failed as ReturnType<typeof vi.fn>).mock.calls[0];
        const message = failedCall[1];

        expect(message.location).toBeUndefined();
        expect(message.stackTrace).toBeUndefined();
    });

    it('should find parent item via truncated alias when Pest v3 truncates testSuiteStarted name', () => {
        const parentItem = ctrl.createTestItem(
            'tests/Unit/SampleTests.php::`something` \u2192 it should detect OK but does not',
            'it should detect OK but does not',
            Uri.file('/project/tests/SampleTests.php'),
        );
        const obs = new TestResultObserver(
            queue,
            testRun,
            buildTestItemById([testItem, parentItem]),
        );

        obs.testSuiteStarted({
            event: 'testSuiteStarted' as unknown as TeamcityEvent,
            id: 'tests/Unit/SampleTests.php::`something` \u2192 it should detect OK but does n',
            flowId: 1,
            name: '`something` \u2192 it should detect OK but does n',
        } as unknown as TestSuiteStarted);

        expect(testRun.started).toHaveBeenCalledWith(parentItem);
    });

    it('should mark parent passed via truncated alias when Pest v3 truncates testSuiteFinished name', () => {
        const parentItem = ctrl.createTestItem(
            'tests/Unit/SampleTests.php::`something` \u2192 it should detect OK but does not',
            'it should detect OK but does not',
            Uri.file('/project/tests/SampleTests.php'),
        );
        const obs = new TestResultObserver(
            queue,
            testRun,
            buildTestItemById([testItem, parentItem]),
        );

        obs.testSuiteFinished({
            event: 'testSuiteFinished' as unknown as TeamcityEvent,
            id: 'tests/Unit/SampleTests.php::`something` \u2192 it should detect OK but does n',
            flowId: 1,
            name: '`something` \u2192 it should detect OK but does n',
        } as unknown as TestSuiteFinished);

        expect(testRun.passed).toHaveBeenCalledWith(parentItem);
    });

    it('should not match arch test item when runtime id differs from truncated alias', () => {
        const parentItem = ctrl.createTestItem(
            'tests/Unit/ArchTest.php::preset  \u2192 php ',
            'preset  \u2192 php ',
            Uri.file('/project/tests/ArchTest.php'),
        );
        const obs = new TestResultObserver(
            queue,
            testRun,
            buildTestItemById([testItem, parentItem]),
        );

        obs.testStarted({
            event: 'testStarted' as unknown as TeamcityEvent,
            id: 'tests/Unit/ArchTest.php::preset  \u2192 php',
            flowId: 1,
            name: 'preset  \u2192 php',
        } as never);

        expect(testRun.started).not.toHaveBeenCalledWith(parentItem);
    });

    it('should mark suite as failed when TestSuiteFinished reports a failed count', () => {
        observer.testSuiteFinished({
            event: 'testSuiteFinished' as unknown as TeamcityEvent,
            id: testItem.id,
            flowId: 1,
            name: 'test_example',
            passed: 0,
            failed: 1,
            skipped: 0,
        } as unknown as TestSuiteFinished);

        expect(testRun.passed).not.toHaveBeenCalledWith(testItem);
        expect(testRun.failed).toHaveBeenCalledWith(testItem, expect.anything());
    });

    it('should mark suite as passed when TestSuiteFinished reports no failures', () => {
        observer.testSuiteFinished({
            event: 'testSuiteFinished' as unknown as TeamcityEvent,
            id: testItem.id,
            flowId: 1,
            name: 'test_example',
            passed: 2,
            failed: 0,
            skipped: 1,
        } as unknown as TestSuiteFinished);

        expect(testRun.failed).not.toHaveBeenCalledWith(testItem, expect.anything());
        expect(testRun.passed).toHaveBeenCalledWith(testItem);
    });

    it('flows a failing child test through TestOutputParser into a failed suite TestItem end-to-end', () => {
        const { parser, obs, suiteItem, flowId, testName, finishSuite } = setupAssertionsFlow(
            ctrl,
            queue,
            testRun,
            42,
            'test_is_not_same',
        );

        parser.parse(
            `##teamcity[testFailed name='${testName}' message='Failed asserting that two arrays are identical.' details='' duration='0' flowId='${flowId}']`,
        );
        const childFinished = finalizeResult(
            parser.parse(
                `##teamcity[testFinished name='${testName}' duration='0' flowId='${flowId}']`,
            ) as TestFailed,
            new RemotePathMapper({ cwd: '/' }, {}),
        ) as TestFailed;
        obs.testFailed(childFinished);

        finishSuite();

        expect(testRun.failed).toHaveBeenCalledWith(suiteItem, []);
        expect(testRun.passed).not.toHaveBeenCalledWith(suiteItem);
    });

    it('flows an all-passing suite through TestOutputParser into a passed suite TestItem end-to-end', () => {
        const { parser, obs, suiteItem, flowId, testName, finishSuite } = setupAssertionsFlow(
            ctrl,
            queue,
            testRun,
            43,
            'test_passed',
        );

        const childFinished = parser.parse(
            `##teamcity[testFinished name='${testName}' duration='0' flowId='${flowId}']`,
        ) as TestFinished;
        obs.testFinished(childFinished);

        finishSuite();

        expect(testRun.failed).not.toHaveBeenCalledWith(suiteItem, expect.anything());
        expect(testRun.passed).toHaveBeenCalledWith(suiteItem);
    });

    it('should not use TestMessage.diff when expected/actual are missing', () => {
        const diffSpy = vi.spyOn(TestMessage, 'diff');

        observer.testFailed(
            createTestFailed({
                expected: undefined,
                actual: undefined,
            }),
        );

        expect(diffSpy).not.toHaveBeenCalled();
        expect(testRun.failed).toHaveBeenCalled();
        diffSpy.mockRestore();
    });

    describe('Pest ->only() pending test cleanup on done()', () => {
        function buildQueueWithOnlySibling() {
            const file = '/project/tests/OnlyTest.php';
            const onlyItem = ctrl.createTestItem(
                'Tests\\OnlyTest::it is the only one',
                'it is the only one',
                Uri.file(file),
            );
            const otherItem = ctrl.createTestItem(
                'Tests\\OnlyTest::it never runs',
                'it never runs',
                Uri.file(file),
            );

            const localQueue = new Map<TestDefinition, TestItem>();
            localQueue.set(createTestDefinition({ file, annotations: { only: true } }), onlyItem);
            localQueue.set(createTestDefinition({ file, annotations: {} }), otherItem);

            const testItemById = buildTestItemById([onlyItem, otherItem]);
            const obs = new TestResultObserver(
                localQueue,
                testRun,
                testItemById,
                new Set([otherItem.id]),
            );

            return { obs, onlyItem, otherItem };
        }

        it('marks non-only tests left pending in the same file as skipped when done() is called', () => {
            const { obs, otherItem } = buildQueueWithOnlySibling();

            obs.done();

            expect(testRun.skipped).toHaveBeenCalledWith(otherItem);
        });

        it('does not mark the only-flagged test itself as skipped', () => {
            const { obs, onlyItem } = buildQueueWithOnlySibling();

            obs.done();

            expect(testRun.skipped).not.toHaveBeenCalledWith(onlyItem);
        });

        it('does not skip a test that already reported a result before done()', () => {
            const { obs, otherItem } = buildQueueWithOnlySibling();

            obs.testFinished({
                event: 'testFinished' as unknown as TeamcityEvent,
                id: 'Tests\\OnlyTest::it never runs',
                flowId: 1,
                name: 'it never runs',
                file: '/project/tests/OnlyTest.php',
                locationHint: '',
                duration: 1,
            } as TestFinished);

            obs.done();

            expect(testRun.skipped).not.toHaveBeenCalledWith(otherItem);
        });

        it('does not skip anything when no test in the file is marked only', () => {
            const file = '/project/tests/PlainTest.php';
            const item = ctrl.createTestItem(
                'Tests\\PlainTest::it does something',
                'it does something',
                Uri.file(file),
            );
            const localQueue = new Map<TestDefinition, TestItem>();
            localQueue.set(createTestDefinition({ file, annotations: {} }), item);
            const obs = new TestResultObserver(localQueue, testRun, buildTestItemById([item]));

            obs.done();

            expect(testRun.skipped).not.toHaveBeenCalledWith(item);
        });
    });
});
