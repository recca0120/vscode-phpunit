import {
    notRunByOnly,
    TeamcityEvent,
    type TestDefinition,
    type TestFailed,
    type TestFinished,
    type TestIgnored,
    type TestResult,
    type TestRunnerObserver,
    type TestStarted,
    type TestSuiteFinished,
    type TestSuiteStarted,
} from '@vscode-phpunit/phpunit';
import {
    Location,
    l10n,
    Position,
    Range,
    type TestItem,
    TestMessage,
    TestMessageStackFrame,
    type TestRun,
    Uri,
} from 'vscode';
import { URI } from 'vscode-uri';

export class TestResultObserver implements TestRunnerObserver {
    private reportedIds = new Set<string>();

    constructor(
        private queue: Map<TestDefinition, TestItem>,
        private testRun: TestRun,
        private testItemById: Map<string, TestItem>,
        private testsNotRunByOnly: (queued: TestDefinition[]) => TestDefinition[] = (queued) =>
            notRunByOnly(queued),
    ) {}

    abort(): void {
        for (const testItem of this.queue.values()) {
            if (this.reportedIds.has(testItem.id)) {
                continue;
            }
            this.testRun.skipped(testItem);
        }
    }

    done(): void {
        this.skipTestsNotRunByOnly();
        this.testRun.end();
    }

    testSuiteStarted(result: TestSuiteStarted): void {
        this.doRun(result, (test) => this.testRun.started(test));
    }

    testStarted(result: TestStarted): void {
        this.doRun(result, (test) => this.testRun.started(test));
    }

    testFinished(result: TestFinished): void {
        this.doRun(result, (test) => this.testRun.passed(test, result.duration), {
            markAsReported: true,
        });
    }

    testFailed(result: TestFailed): void {
        const report = result.category === 'error' ? this.testRun.errored : this.testRun.failed;
        this.doRun(
            result,
            (test) => report.call(this.testRun, test, this.message(result, test), result.duration),
            { markAsReported: true },
        );
    }

    testIgnored(result: TestIgnored): void {
        this.doRun(result, (test) => this.testRun.skipped(test), { markAsReported: true });
    }

    testSuiteFinished(result: TestSuiteFinished): void {
        this.doRun(
            result,
            (test) => {
                if (result.failed > 0) {
                    this.testRun.failed(test, []);
                    return;
                }

                this.testRun.passed(test);
            },
            { markAsReported: true },
        );
    }

    private message(result: TestFailed, test: TestItem) {
        const message =
            result.expected !== undefined && result.actual !== undefined
                ? TestMessage.diff(result.message, result.expected, result.actual)
                : new TestMessage(result.message);

        const { location, stackTrace } = result;
        if (!test.uri || (!location && stackTrace.length === 0)) {
            return message;
        }

        const line = location ? location.line - 1 : (test.range?.start.line ?? 0);
        message.location = new Location(
            location ? Uri.file(location.file) : test.uri,
            new Range(new Position(line, 0), new Position(line, 0)),
        );
        message.stackTrace = stackTrace.map(
            ({ file, line }) =>
                new TestMessageStackFrame(
                    `${file}:${line}`,
                    URI.file(file),
                    new Position(line - 1, 0),
                ),
        );

        return message;
    }

    private doRun(
        result: TestResult,
        updateTestRun: (testItem: TestItem) => void,
        { markAsReported = false }: { markAsReported?: boolean } = {},
    ) {
        for (const testItem of this.find(result)) {
            if (markAsReported) {
                this.reportedIds.add(testItem.id);
            }

            updateTestRun(testItem);
        }
    }

    private find(result: TestResult): TestItem[] {
        if (!('id' in result) || typeof result.id !== 'string') {
            return [];
        }

        const testItem = this.testItemById.get(result.id);
        if (testItem) {
            return [testItem];
        }

        return this.isFault(result) ? this.queuedTestsOf(result.id) : [];
    }

    private isFault({ event }: TestResult): boolean {
        return event === TeamcityEvent.testFailed || event === TeamcityEvent.testIgnored;
    }

    private queuedTestsOf(classId: string): TestItem[] {
        return [...this.queue.values()].filter(({ id }) => id.startsWith(`${classId}::`));
    }

    private skipTestsNotRunByOnly(): void {
        const notRun = new Set(this.testsNotRunByOnly([...this.queue.keys()]));

        for (const [testDef, testItem] of this.queue) {
            if (!notRun.has(testDef) || this.reportedIds.has(testItem.id)) {
                continue;
            }

            this.testRun.skipped(testItem);
            this.testRun.appendOutput(
                `${l10n.t('Skipped: a test in this run is marked with ->only(), so this test did not run.')}\r\n`,
                undefined,
                testItem,
            );
        }
    }
}
