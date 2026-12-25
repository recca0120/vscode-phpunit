import { camelCase } from '../utils';
import type { LineParser } from './LineParser';
import { TeamcityEvent, type TestResultSummary } from './types';

export class SummaryParser implements LineParser<TestResultSummary> {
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

    public parse(text: string) {
        const pattern = /((?<name>[\w\s]+):\s(?<count>\d+)|(?<count2>\d+)\s(?<name2>\w+))[.s,]?/gi;
        const event = TeamcityEvent.testResultSummary;

        const result: TestResultSummary & Record<string, unknown> = { event, text };
        for (const match of text.matchAll(pattern)) {
            const matched = match.groups;
            if (!matched) {
                continue;
            }
            const [name, count] = matched.name
                ? [matched.name, matched.count]
                : [matched.name2, matched.count2];
            result[this.normalize(name)] = parseInt(count, 10);
        }

        const { errors = 0, failures = 0, warnings = 0 } = result;
        this.addMissing(result, 'failed', errors + failures + warnings);

        const { tests = 0, failed = 0, skipped = 0, incomplete = 0 } = result;
        this.addMissing(result, 'passed', tests - failed - skipped - incomplete);

        return result;
    }

    private addMissing(result: TestResultSummary, name: 'failed' | 'passed', count: number) {
        if (result.tests !== undefined && result[name] === undefined && count > 0) {
            result[name] = count;
        }
    }

    private normalize(name: string) {
        name = camelCase(name.trim());

        return name.endsWith('ed') || ['incomplete', 'risky'].includes(name)
            ? name
            : `${name}${name.match(/s$/) ? '' : 's'}`;
    }
}
