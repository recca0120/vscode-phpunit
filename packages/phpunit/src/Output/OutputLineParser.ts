import { DurationParser } from './DurationParser';
import { LabeledValueParser } from './LabeledValueParser';
import type { LineParser } from './LineParser';
import { LocationHintParserFactory } from './LocationHint/LocationHintParserFactory';
import type { Teamcity } from './parseTeamcity';
import { parseTeamcity } from './parseTeamcity';
import { SummaryParser } from './SummaryParser';
import {
    TeamcityEvent,
    type TestConfiguration,
    type TestProcesses,
    type TestResult,
    type TestRuntime,
} from './types';
import { VersionParser } from './VersionParser';

export class OutputLineParser implements LineParser<TestResult | undefined> {
    constructor(private readonly root?: string) {}

    private readonly pattern = /^.*#+teamcity/;
    private readonly filePattern = /(\s+)?(?<file>.+):(?<line>\d+)$/;
    private readonly parsers = [
        new VersionParser(),
        new LabeledValueParser<TestRuntime>('Runtime', TeamcityEvent.testRuntime),
        new LabeledValueParser<TestConfiguration>('Configuration', TeamcityEvent.testConfiguration),
        new LabeledValueParser<TestProcesses>('Processes', TeamcityEvent.testProcesses),
        new DurationParser(),
        new SummaryParser(),
    ];

    public is(text: string): boolean {
        return !!text.match(this.pattern);
    }

    public parse(text: string): TestResult | undefined {
        if (this.is(text)) {
            return this.doParse(text);
        }

        const parser = this.parsers.find((p) => p.is(text));
        return parser?.parse(text);
    }

    private doParse(text: string) {
        const teamcity = parseTeamcity(text);

        return {
            ...teamcity,
            ...this.parseLocationHint(teamcity),
            ...this.parseDetails(teamcity),
        } as TestResult;
    }

    private parseDetails(teamcity: Teamcity): Partial<TestResult> {
        const isFault =
            teamcity.event === TeamcityEvent.testFailed ||
            teamcity.event === TeamcityEvent.testIgnored;
        if (!isFault && !('details' in teamcity)) {
            return {};
        }

        let message = teamcity.message ?? '';
        const details = this.parseFileAndLine(message);
        details.forEach(({ file, line }) => {
            message = message.replace(`${file}:${line}`, '');
        });

        return {
            message: message.trim(),
            details: [...details, ...this.parseFileAndLine(teamcity.details ?? '')],
        };
    }

    private parseFileAndLine(text: string) {
        return text
            .trim()
            .split(/\r\n|\n/g)
            .flatMap((input) => {
                const match = input.match(this.filePattern);
                if (!match?.groups) {
                    return [];
                }
                return {
                    file: match.groups.file.replace(/^(-)+|^at\s+/, '').trim(),
                    line: Number.parseInt(match.groups.line, 10),
                };
            });
    }

    private parseLocationHint(argv: Teamcity): Partial<TestResult> {
        if (!argv.locationHint) {
            return {};
        }

        return LocationHintParserFactory.create(argv.locationHint).parse(
            argv.locationHint,
            argv.name,
            this.root,
        );
    }
}
