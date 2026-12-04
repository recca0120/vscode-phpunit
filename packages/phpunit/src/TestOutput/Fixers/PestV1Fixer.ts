import { fqnToPath } from '../../utils';
import type { TestResultCache } from '../TestResultCache';
import { TeamcityEvent, type TestResult } from '../types';

type TestResultExt = TestResult & { flowId?: number; name?: string; id?: string };

function matchFlowIdCandidate(tr: TestResultExt, candidate: TestResult): boolean {
    const r = candidate as TestResultExt;
    if (tr.event !== TeamcityEvent.testStarted) {
        return candidate.event === TeamcityEvent.testStarted && r.name === tr.name;
    }

    const classFQN = tr.id?.match(/\((?<classFQN>.+)\)/)?.groups?.classFQN;
    return !!classFQN && r.id === `${fqnToPath(classFQN)}Test`;
}

export const PestV1Fixer = {
    restoreMissingFlowId(cache: TestResultCache, testResult?: TestResult) {
        if (!testResult) {
            return testResult;
        }

        const tr = testResult as TestResult & { flowId?: number; name?: string; id?: string };
        if (tr.flowId) {
            return testResult;
        }

        const fixableEvents = new Set([
            TeamcityEvent.testStarted,
            TeamcityEvent.testFailed,
            TeamcityEvent.testIgnored,
        ]);
        if ('event' in testResult && !fixableEvents.has(testResult.event)) {
            return testResult;
        }

        const match = cache.findLast((r) => matchFlowIdCandidate(tr, r));
        tr.flowId = (match as (TestResult & { flowId?: number }) | undefined)?.flowId;

        return testResult;
    },
};
