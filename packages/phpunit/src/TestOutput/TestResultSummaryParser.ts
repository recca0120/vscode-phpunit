import { camelCase } from '../utils';
import type { LineParser } from './LineParser';
import { TeamcityEvent, type TestResultSummary } from './types';

export class TestResultSummaryParser implements LineParser<TestResultSummary> {
    private readonly pattern = (() => {
        const items = [
            'Error(s)?',
            'Failure(s)?',
            'Skipped',
            'Incomplete',
            'Risky',
            'PHPUnit Deprecations',
        ];
        const end = '\\s+(\\d+)[\\.\\s,]\\s?';
        const tests = `Test(s)?:${end}`;
        const assertions = `(Assertions:${end})?`;

        return new RegExp(
            [
                `^OK\\s+\\(\\d+\\stest(s)?`,
                `s*${tests}${assertions}((${items.join('|')}):${end})*`,
            ].join('|'),
            'ig',
        );
    })();

    public is(text: string) {
        return !!text.match(this.pattern);
    }

    public parse(text: string): TestResultSummary {
        const result: TestResultSummary = {
            event: TeamcityEvent.testResultSummary,
            text,
            ...this.readCounts(text),
        };
        if (result.tests === undefined) {
            return result;
        }

        const { errors = 0, failures = 0, warnings = 0, skipped = 0, incomplete = 0 } = result;
        const failed = result.failed ?? this.positive(errors + failures + warnings);
        const passed =
            result.passed ?? this.positive(result.tests - (failed ?? 0) - skipped - incomplete);

        return {
            ...result,
            ...(failed !== undefined && { failed }),
            ...(passed !== undefined && { passed }),
        };
    }

    private readCounts(text: string): Record<string, number> {
        const counts =
            /(?:(?<name>[\w\s]+):\s(?<count>\d+)|(?<countFirst>\d+)\s(?<nameLast>\w+))[.s,]?/gi;

        return Object.fromEntries(
            [...text.matchAll(counts)].map(({ groups = {} }) => [
                this.normalize(groups.name ?? groups.nameLast),
                Number(groups.count ?? groups.countFirst),
            ]),
        );
    }

    private positive(count: number): number | undefined {
        return count > 0 ? count : undefined;
    }

    private normalize(name: string) {
        name = camelCase(name.trim());

        return name.endsWith('ed') || ['incomplete', 'risky'].includes(name)
            ? name
            : `${name}${name.match(/s$/) ? '' : 's'}`;
    }
}
