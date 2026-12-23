import { EOL } from '../constants';
import type { TestFailed } from '../TestOutput/types';
import type { AnsiStyle } from './AnsiStyle';

const PRINTED_ARRAY = /^Array\s+&0\s+[([]/m;

export class DiffReport {
    private readonly header: string[];

    constructor(
        header: string | false,
        private readonly style: AnsiStyle,
    ) {
        this.header = header ? header.split('\n') : [];
    }

    write({ expected, actual }: TestFailed): string | undefined {
        if (!expected || !actual) {
            return undefined;
        }

        const lines = PRINTED_ARRAY.test(expected)
            ? this.compareArrays(expected, actual)
            : this.compareValues(expected, actual);

        return [...this.header, ...lines, ''].join(EOL);
    }

    private compareValues(expected: string, actual: string): string[] {
        return [this.style.diffExpected(`- ${expected}`), this.style.diffActual(`+ ${actual}`)];
    }

    private compareArrays(expected: string, actual: string): string[] {
        return [
            ' Array &0 [',
            this.style.diffExpected(this.writeItems(expected, '-')),
            this.style.diffActual(this.writeItems(actual, '+')),
            ' ]',
        ];
    }

    private writeItems(printedArray: string, sign: string): string {
        return printedArray
            .replace(/^Array\s+&0\s+[([]/, '')
            .replace(/[)\]]$/, '')
            .trim()
            .split(/\r\n|\n/)
            .map((item) => `${sign}    ${item.trim()}`)
            .join(EOL);
    }
}
