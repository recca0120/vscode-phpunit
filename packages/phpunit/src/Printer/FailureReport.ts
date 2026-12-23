import { EOL } from '../constants';
import type { TestFailed } from '../TestOutput/types';
import type { AnsiStyle } from './AnsiStyle';
import { DiffReport } from './DiffReport';
import { displayNameOf } from './displayNameOf';
import { fillTemplate, hasPlaceholder, type TemplateValues } from './fillTemplate';
import type { ErrorGroupCategory, PrinterFormat } from './PrinterFormat';
import { fileFormat, readSourceSnippet } from './SourceFileReader';

export class FailureReport {
    private readonly diff: DiffReport;

    constructor(
        private readonly format: PrinterFormat,
        private readonly style: AnsiStyle,
    ) {
        this.diff = new DiffReport(format.error.diff.header, style);
    }

    writeAll(failures: TestFailed[]): string {
        const { groups } = this.format.error;
        if (!groups) {
            return this.writeList(failures);
        }

        return groups.categories
            .map((group) => ({
                group,
                members: failures.filter(({ category }) => category === group.type),
            }))
            .filter(({ members }) => members.length > 0)
            .map(({ group, members }) => this.writeGroup(group, members))
            .join(EOL + EOL + groups.separator + EOL + EOL);
    }

    writeOne(failure: TestFailed, number = 1): string {
        const values = this.valuesOf(failure, number);

        return this.format.error.template
            .split('\n')
            .map((template) => ({ template, line: fillTemplate(template, values) }))
            .filter(({ template, line }) => !hasPlaceholder(template) || line.trim() !== '')
            .map(({ line }) => line)
            .join(EOL);
    }

    private writeGroup({ singular, plural }: ErrorGroupCategory, members: TestFailed[]): string {
        const title = members.length === 1 ? singular : plural;

        return (
            title.replace('{count}', String(members.length)) + EOL + EOL + this.writeList(members)
        );
    }

    private writeList(failures: TestFailed[]): string {
        return failures.map((failure, index) => this.writeOne(failure, index + 1)).join(EOL);
    }

    private valuesOf(failure: TestFailed, number: number): TemplateValues {
        const [icon, label] = this.format.icons.failed;

        return {
            separator: this.style.horizontalRule(),
            index: String(number),
            icon: this.style.failed(icon),
            label: this.style.failedBadge(label),
            name: displayNameOf(failure),
            ...this.classNamesOf(failure),
            id: failure.id,
            duration: this.style.info(String(failure.duration)),
            message: this.style.bold(failure.message),
            diff: this.diff.write(failure),
            snippet: this.writeSnippet(failure),
            details: this.writeDetails(failure),
        };
    }

    private classNamesOf({ id }: TestFailed): { class: string; fqcn: string } {
        if (!id.includes('::')) {
            return { class: id, fqcn: id };
        }
        const [fqcn] = id.split('::');

        return { class: fqcn.slice(fqcn.lastIndexOf('\\') + 1), fqcn };
    }

    private writeSnippet({ details, file }: TestFailed): string | undefined {
        const detail = details.find((candidate) => candidate.file === file) ?? details[0];
        if (!detail) {
            return undefined;
        }

        return readSourceSnippet(
            detail.file,
            detail.line,
            this.style.isEnabled ? this.style : undefined,
            detail.displayFile ?? detail.file,
        )?.join(EOL);
    }

    private writeDetails({ details }: TestFailed): string | undefined {
        if (details.length === 0) {
            return undefined;
        }

        const width = String(details.length).length;
        const lines = details.map(({ file, line, displayFile }, index) =>
            fillTemplate(this.format.error.detail.line, {
                index: String(index + 1).padStart(width),
                file: fileFormat(displayFile ?? file, line),
            }),
        );

        return ['', ...lines].join(EOL);
    }
}
