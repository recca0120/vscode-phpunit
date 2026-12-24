import stripAnsi from 'strip-ansi';
import {
    TeamcityEvent,
    type TestFailed,
    type TestFinished,
    type TestIgnored,
    type TestResult,
    type TestStarted,
    type TestSuiteFinished,
    type TestSuiteStarted,
} from '.';
import { ParallelLineFixer } from './Fixers/ParallelLineFixer';
import { PestMissingStartFixer } from './Fixers/PestMissingStartFixer';
import { PestParallelFixer } from './Fixers/PestParallelFixer';
import { PestV1Fixer } from './Fixers/PestV1Fixer';
import { PHPUnitClassResultFixer } from './Fixers/PHPUnitClassResultFixer';
import { PHPUnitMissingStartFixer } from './Fixers/PHPUnitMissingStartFixer';
import { PHPUnitRepetitionFixer } from './Fixers/PHPUnitRepetitionFixer';
import { OutputLineParser } from './OutputLineParser';
import { classifyEvent, SuiteAggregator } from './SuiteAggregator';
import { TestResultCache } from './TestResultCache';

export class TestOutputParser {
    private cache = new TestResultCache();
    private suites = new SuiteAggregator();
    private parallelLineFixer = new ParallelLineFixer();
    private phpUnitClassResultFixer = new PHPUnitClassResultFixer();
    private phpUnitRepetitionFixer = new PHPUnitRepetitionFixer();

    constructor(
        private lineParser: OutputLineParser = new OutputLineParser(),
        private pestParallelFixer = new PestParallelFixer(),
    ) {}

    static forTests(knownIds: Iterable<string>, root?: string): TestOutputParser {
        return new TestOutputParser(new OutputLineParser(root), new PestParallelFixer(knownIds));
    }

    restoreLines(line: string): string[] {
        return this.parallelLineFixer.restore(line);
    }

    parse(input: string | Buffer): TestResult | undefined {
        let result = this.lineParser.parse(stripAnsi(input.toString()));
        result = PestV1Fixer.restoreMissingFlowId(this.cache, result);
        result = this.pestParallelFixer.restoreId(result);

        if (!this.isDispatchable(result)) {
            return result;
        }
        if (this.phpUnitClassResultFixer.isRepeated(this.cache, result)) {
            return undefined;
        }

        return this.phpUnitRepetitionFixer.mergeRepetitions(
            this.pestParallelFixer.restoreName(this.dispatch(result)),
        );
    }

    private isDispatchable(
        result?: TestResult,
    ): result is TestResult & { name: string; flowId: number } {
        return !!result && 'event' in result && 'name' in result && 'flowId' in result;
    }

    private dispatch(result: TestResult): TestResult | undefined {
        switch (result.event) {
            case TeamcityEvent.testSuiteStarted:
            case TeamcityEvent.testStarted:
                return this.handleStarted(result as TestSuiteStarted | TestStarted);
            case TeamcityEvent.testFailed:
            case TeamcityEvent.testIgnored:
                return this.handleFault(result as TestFailed | TestIgnored);
            case TeamcityEvent.testSuiteFinished:
            case TeamcityEvent.testFinished:
                return this.handleFinished(result as TestSuiteFinished | TestFinished);
            default:
                return undefined;
        }
    }

    private handleStarted(testResult: TestSuiteStarted | TestStarted) {
        this.cache.set(testResult, testResult);

        if (testResult.event === TeamcityEvent.testSuiteStarted) {
            this.suites.open(testResult.flowId);
        }

        return testResult;
    }

    private handleFault(testResult: TestFailed | TestIgnored): TestResult | undefined {
        const prevTestResult = this.cache.get(testResult);

        if (!prevTestResult) {
            const fixed = this.assignMissingId(testResult);
            this.suites.record(fixed.flowId, fixed.event);

            return fixed;
        }

        if (this.isStarted(prevTestResult)) {
            this.cache.set(testResult, { ...prevTestResult, ...testResult });
            return undefined;
        }

        this.mergeFaultDetails(prevTestResult as TestFailed | TestIgnored, testResult);
        this.cache.set(testResult, prevTestResult);

        return undefined;
    }

    private assignMissingId(testResult: TestFailed | TestIgnored) {
        const fixed = PHPUnitMissingStartFixer.assignIdWithoutTestStarted(this.cache, testResult);

        return PestMissingStartFixer.assignIdWithoutTestStarted(this.cache, fixed);
    }

    private mergeFaultDetails(target: TestFailed | TestIgnored, source: TestFailed | TestIgnored) {
        if (source.message) {
            target.message += `\n\n${source.message}`;
        }
        target.details.push(...source.details);
    }

    private handleFinished(testResult: TestSuiteFinished | TestFinished) {
        const prevTestResult = this.cache.get(testResult);
        if (!prevTestResult) {
            return;
        }

        const event = this.isFault(prevTestResult) ? prevTestResult.event : testResult.event;
        const result = { ...prevTestResult, ...testResult, event };
        this.cache.delete(testResult);

        if (testResult.event === TeamcityEvent.testSuiteFinished) {
            const counts = this.suites.close(testResult.flowId);
            if (this.isFault(prevTestResult)) {
                this.suites.record(testResult.flowId, event);
            }

            return { ...result, ...counts };
        }

        this.suites.record(testResult.flowId, event);

        return result;
    }

    private isStarted({ event }: TestResult) {
        return event === TeamcityEvent.testStarted || event === TeamcityEvent.testSuiteStarted;
    }

    private isFault(testResult: TestResult) {
        return classifyEvent(testResult.event) !== 'passed';
    }
}
