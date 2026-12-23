import { datasetNaming } from '../../Dataset/DatasetNaming';
import { toPosixPath } from '../../utils';
import type { TestResultCache } from '../TestResultCache';
import { TeamcityEvent, type TestResult } from '../types';

const NORMALIZED_DATA_SET = /\swith\sdata\sset\s"(?:\(|dataset\s")/;
const V1_DATA_SET =
    /^(?<test>.+?\.php::.+?)\swith\s(?<data>(?:\((?:'|-?\d|true\b|false\b|null\b)|data\sset\s").*[)"\d])$/s;

function toDataSetLabel(locationHint: string) {
    if (NORMALIZED_DATA_SET.test(locationHint)) {
        return locationHint;
    }

    const matched = locationHint.match(V1_DATA_SET);
    if (!matched?.groups) {
        return locationHint;
    }

    const { test, data } = matched.groups;
    const label = data.replace(/(^| \/ )data set "/g, '$1dataset "');

    return `${test} with ${datasetNaming.named(label)}`;
}

const isAbsolutePath = (path: string) => /^([A-Za-z]:)?\//.test(path);

const relativeToRoot = (path: string, root?: string) => {
    if (!root) {
        return undefined;
    }
    const base = `${toPosixPath(root).replace(/\/$/, '')}/`;

    return path.toLowerCase().startsWith(base.toLowerCase()) ? path.slice(base.length) : undefined;
};

type TestResultExt = TestResult & { flowId?: number; name?: string; locationHint?: string };

function matchFlowIdCandidate(tr: TestResultExt, candidate: TestResult): boolean {
    const r = candidate as TestResultExt;
    if (tr.event !== TeamcityEvent.testStarted) {
        return candidate.event === TeamcityEvent.testStarted && r.name === tr.name;
    }

    const classFQN = tr.locationHint?.match(/::\\(?<classFQN>[^:]+)::/)?.groups?.classFQN;
    return !!classFQN && candidate.event === TeamcityEvent.testSuiteStarted && r.name === classFQN;
}

export const PestV1Fixer = {
    normalizeLocationHint(locationHint: string, root?: string) {
        if (!isAbsolutePath(locationHint)) {
            return toDataSetLabel(locationHint);
        }

        return toDataSetLabel(
            relativeToRoot(locationHint, root) ??
                locationHint.substring(locationHint.lastIndexOf('tests/')),
        );
    },

    restoreMissingFlowId(cache: TestResultCache, testResult?: TestResult) {
        if (!testResult) {
            return testResult;
        }

        const tr = testResult as TestResultExt;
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
