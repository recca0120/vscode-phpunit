import type { TestResultCache } from '../TestResultCache';
import { TeamcityEvent, type TestResult, type TestStarted } from '../types';

type NamedResult = TestResult & { name: string; flowId: number };

export class PHPUnitClassResultFixer {
    private startedClasses = new Set<string>();

    isRepeated(cache: TestResultCache, result: NamedResult): boolean {
        const key = `${result.name}-${result.flowId}`;

        if (result.event === TeamcityEvent.testFinished) {
            return this.startedClasses.delete(key);
        }
        if (!this.isStartOfOpenClass(cache, result)) {
            return false;
        }
        this.startedClasses.add(key);

        return true;
    }

    private isStartOfOpenClass(cache: TestResultCache, result: NamedResult): boolean {
        return (
            result.event === TeamcityEvent.testStarted &&
            !(result as TestStarted).locationHint &&
            cache.get(result)?.event === TeamcityEvent.testSuiteStarted
        );
    }
}
