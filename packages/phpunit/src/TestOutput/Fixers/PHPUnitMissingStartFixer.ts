import { LocationHintParserFactory } from '../LocationHint/LocationHintParserFactory';
import type { TestResultCache } from '../TestResultCache';
import type { TestFailed, TestIgnored } from '../types';

export const PHPUnitMissingStartFixer = {
    assignIdWithoutTestStarted(cache: TestResultCache, testResult: TestFailed | TestIgnored) {
        if (testResult.id) {
            return testResult;
        }

        const prevTestResult = cache.findByPattern(/^(php_qn):\/\//, testResult);
        if (!prevTestResult) {
            return testResult;
        }

        if (!testResult.locationHint) {
            const parts = prevTestResult.locationHint?.split('::') ?? [];
            const locationHint = parts.slice(0, Math.max(2, parts.length - 1)).join('::');
            testResult.locationHint = [locationHint, testResult.name]
                .filter((value) => !!value)
                .join('::');
        }

        const parser = LocationHintParserFactory.create(testResult.locationHint);
        const { id, file } = parser.parse(testResult.locationHint, testResult.name);
        testResult.id = id;
        testResult.file = file;

        return testResult;
    },
};
