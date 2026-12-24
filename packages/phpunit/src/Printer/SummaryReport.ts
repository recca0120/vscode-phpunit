import type { TestResultSummary } from '../TestOutput/types';
import type { AnsiStyle } from './AnsiStyle';
import type { TemplateValues } from './fillTemplate';

const COUNTS = [
    'tests',
    'assertions',
    'errors',
    'failures',
    'warnings',
    'skipped',
    'incomplete',
    'risky',
    'passed',
    'failed',
] as const;

export class SummaryReport {
    constructor(private readonly style: AnsiStyle) {}

    valuesOf(result: TestResultSummary): TemplateValues {
        return {
            text: result.text.trim(),
            summary: this.summaryOf(result),
            ...Object.fromEntries(
                COUNTS.map((name) => [name, this.colorCount(result, result[name])]),
            ),
        };
    }

    private summaryOf({ failed, skipped, passed, assertions, text }: TestResultSummary): string {
        const parts = [
            failed ? this.style.failed(`${failed} failed`) : '',
            skipped ? this.style.ignored(`${skipped} skipped`) : '',
            passed ? this.style.passed(`${passed} passed`) : '',
        ].filter((part) => part !== '');

        return parts.length > 0
            ? `Tests:  ${parts.join(', ')} (${assertions ?? 0} assertions)`
            : text.trim();
    }

    private colorCount(
        { failed, failures, errors }: TestResultSummary,
        count: number | undefined,
    ): string | undefined {
        if (count === undefined || count === null) {
            return undefined;
        }
        const hasFailures = (failed ?? failures ?? errors ?? 0) > 0;

        return hasFailures ? this.style.failed(String(count)) : this.style.passed(String(count));
    }
}
