import { EOL } from '../constants';
import {
    TeamcityEvent,
    type TestConfiguration,
    type TestDuration,
    type TestFailed,
    type TestFinished,
    type TestIgnored,
    type TestProcesses,
    type TestResult,
    type TestResultSummary,
    type TestRuntime,
    type TestStarted,
    type TestSuiteFinished,
    type TestSuiteStarted,
    type TestVersion,
} from '../TestOutput/types';
import { AnsiStyle, DEFAULT_THEME } from './AnsiStyle';
import { displayNameOf } from './displayNameOf';
import { FailureReport } from './FailureReport';
import { fillTemplate, type TemplateValues } from './fillTemplate';
import { PrintedOutputStore } from './PrintedOutputStore';
import type { IconSet, PrinterFormat } from './PrinterFormat';
import { SummaryReport } from './SummaryReport';

const PRINTED_OUTPUT_PATTERN =
    /(This test printed output|Test code or tested code printed unexpected output):(?<output>.*)/i;

export class Printer {
    private readonly printedOutputStore = new PrintedOutputStore();
    private readonly isDotMode: boolean;
    private readonly isInlineError: boolean;
    private readonly style: AnsiStyle;
    private readonly failureReport: FailureReport;
    private readonly summaryReport: SummaryReport;
    private command = '';
    private failures: TestFailed[] = [];

    constructor(private readonly format: PrinterFormat) {
        this.isDotMode = format.finished.includes('{status_dot}');
        this.isInlineError = format.error.display === 'inline';
        this.style = new AnsiStyle(
            format.colors === false ? false : { ...DEFAULT_THEME, ...format.colors },
        );
        this.failureReport = new FailureReport(format, this.style);
        this.summaryReport = new SummaryReport(this.style);
    }

    start(command?: string): string | undefined {
        this.printedOutputStore.clear();
        this.command = command ?? '';
        this.failures = [];

        return command ? this.line(command) : undefined;
    }

    error(text: string) {
        return `${this.command}${EOL}❌ ${text}`;
    }

    testVersion({ text, phpunit, paratest }: TestVersion) {
        const [icon, label] = this.format.icons.version;

        return this.fillLine(this.format.version, {
            icon,
            label,
            text: this.style.info(text),
            phpunit,
            paratest,
        });
    }

    testProcesses({ text, processes }: TestProcesses) {
        return this.fillLine(this.format.processes, { text, processes });
    }

    testRuntime({ text, runtime }: TestRuntime) {
        return this.fillLine(this.format.runtime, { text, runtime });
    }

    testConfiguration({ text, configuration }: TestConfiguration) {
        const line = this.fillLine(this.format.configuration, { text, configuration });

        return line && this.line(line);
    }

    testSuiteStarted({ id, name, file }: TestSuiteStarted): string | undefined {
        if (this.shouldSkipSuite(id, file)) {
            return undefined;
        }
        const [, label] = this.format.icons.version;

        return this.fillLine(this.format.suiteStarted, {
            label: this.style.startedBadge(label),
            id: this.style.bold(id),
            name: this.style.bold(name),
        });
    }

    testStarted({ id, name }: TestStarted): string | undefined {
        this.printedOutputStore.setCurrent(name);

        return this.fillLine(this.format.started, { id, name });
    }

    testFinished(result: TestFinished | TestFailed): string {
        if (result.event === TeamcityEvent.testFailed) {
            return this.testFailed(result as TestFailed);
        }

        const tone = this.isDotMode ? 'info' : 'passed';
        return this.writeResult(this.format.finished, {
            ...this.valuesOf(result, 'passed', tone),
            status_dot: this.style[tone]('.'),
        });
    }

    testIgnored(result: TestIgnored): string {
        return this.writeResult(this.format.ignored, {
            ...this.valuesOf(result, 'ignored', 'ignored'),
            status_dot: this.style[this.isDotMode ? 'skippedDot' : 'ignored']('S'),
            message: result.message,
        });
    }

    testSuiteFinished({ id, file }: TestSuiteFinished): string | undefined {
        return this.shouldSkipSuite(id, file)
            ? undefined
            : this.fillLine(this.format.suiteFinished, {});
    }

    testDuration({ text, time, memory }: TestDuration) {
        return this.writeEnding(this.format.duration, { text: text.trim(), time, memory });
    }

    testResultSummary(result: TestResultSummary) {
        return this.writeEnding(this.format.resultSummary, this.summaryReport.valuesOf(result));
    }

    end(): string | undefined {
        if (this.failures.length === 0) {
            return undefined;
        }

        const report = this.failureReport.writeAll(this.failures);
        this.failures = [];

        return this.isDotMode ? EOL + EOL + report + EOL : report + EOL;
    }

    close(): string | undefined {
        return this.end();
    }

    flushOutput(result?: TestResult) {
        const text = result ? this.takePrintedOutput(result) : this.printedOutputStore.flush();

        return text ? `${EOL}${text}${EOL}` : undefined;
    }

    appendOutput(line: string) {
        this.printedOutputStore.append(line);
    }

    private testFailed(result: TestFailed): string {
        const values = this.valuesOf(result, 'failed', 'failed');
        if (this.isInlineError) {
            const status = fillTemplate(this.format.failed, {
                ...values,
                status_dot: this.failedDot('F'),
            });

            return this.line(status) + this.failureReport.writeOne(result);
        }

        this.failures.push(result);
        return this.writeResult(this.format.failed, {
            ...values,
            status_dot: this.failedDot(result.category === 'error' ? 'E' : 'F'),
        });
    }

    private failedDot(dot: 'E' | 'F'): string {
        if (!this.isDotMode) {
            return this.style.failed(dot);
        }

        return dot === 'E' ? this.style.errorDot(dot) : this.style.failedDot(dot);
    }

    private valuesOf(
        result: TestFinished | TestFailed | TestIgnored,
        iconName: keyof IconSet,
        tone: 'passed' | 'failed' | 'ignored' | 'info',
    ): TemplateValues {
        const [icon, label] = this.format.icons[iconName];
        const name = displayNameOf(result);

        return {
            icon: this.style[tone](icon),
            label: this.style[tone](label),
            name: tone === 'failed' ? name : this.style.info(name),
            id: result.id,
            duration: this.style.info(String(result.duration)),
        };
    }

    private writeResult(template: string, values: TemplateValues): string {
        const text = fillTemplate(template, values);

        return this.isDotMode ? text : this.line(text);
    }

    private writeEnding(template: string | false, values: TemplateValues): string | undefined {
        const failures = this.end();
        this.printedOutputStore.setCurrent(undefined);
        const ending = this.fillLine(template, values);

        return failures && ending ? failures + ending : (failures ?? ending);
    }

    private shouldSkipSuite(id?: string, file?: string): boolean {
        return !id || id.includes('::') || (!file && !id.includes('\\'));
    }

    private takePrintedOutput(result: TestResult): string | undefined {
        const message = 'message' in result ? String(result.message) : '';
        const matched = message.match(PRINTED_OUTPUT_PATTERN);

        return matched
            ? matched.groups?.output.trim()
            : this.printedOutputStore.take('name' in result ? result.name : '');
    }

    private fillLine(template: string | false, values: TemplateValues): string | undefined {
        return template === false ? undefined : this.line(fillTemplate(template, values));
    }

    private line(text: string): string {
        return text + EOL;
    }
}
