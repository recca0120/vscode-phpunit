import { TeamcityEvent, type TestResult } from '../types';

type LastTest = { id?: string; failed: boolean };
type NamedResult = TestResult & { id?: string; name: string; flowId: number };

const REPETITION = / \((?:repetition|attempt) \d+ of \d+\)$/;

export class PHPUnitRepetitionFixer {
    private lastTests = new Map<number, LastTest>();

    mergeRepetitions(result?: TestResult): TestResult | undefined {
        if (!result) {
            return undefined;
        }

        const named = result as NamedResult;
        if (named.event === TeamcityEvent.testSuiteStarted) {
            this.lastTests.delete(named.flowId);
            return named;
        }
        if (named.event === TeamcityEvent.testSuiteFinished) {
            return this.withoutSuiteOfOneTest(named);
        }

        return this.withoutRepetition(named);
    }

    private withoutSuiteOfOneTest(suite: NamedResult): TestResult | undefined {
        const last = this.lastTests.get(suite.flowId);
        this.lastTests.delete(suite.flowId);

        return last?.id && last.id === suite.id ? undefined : suite;
    }

    private withoutRepetition(result: NamedResult): TestResult | undefined {
        const id = result.id?.replace(REPETITION, '');
        const last = this.lastTests.get(result.flowId);
        const failed = result.event === TeamcityEvent.testFailed;
        const failedBefore = last?.id === id && !!last?.failed;
        this.lastTests.set(result.flowId, { id, failed: failed || failedBefore });

        if (!REPETITION.test(result.name)) {
            return result;
        }
        if (failedBefore && !failed) {
            return undefined;
        }

        return { ...result, id, name: result.name.replace(REPETITION, '') } as TestResult;
    }
}
