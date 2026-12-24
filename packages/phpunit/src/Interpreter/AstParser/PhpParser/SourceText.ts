import type { RawLocation, RawNode, RawPosition } from './rawNode';

const SPACES_AND_COMMENTS = /^(?:\s+|\/\*[\s\S]*?\*\/|\/\/[^\n]*|#(?!\[)[^\n]*)*/;

export class SourceText {
    private lineStarts?: number[];

    constructor(private readonly text: string) {}

    withoutLastSemicolon(loc: RawLocation | undefined): RawLocation | undefined {
        if (!loc?.source?.endsWith(';')) {
            return loc;
        }

        return { ...loc, end: this.positionAt(loc.end.offset - 1) };
    }

    withNextSemicolon(loc: RawLocation | undefined): RawLocation | undefined {
        if (!loc || this.text[loc.end.offset] !== ';') {
            return loc;
        }

        return { ...loc, end: this.positionAt(loc.end.offset + 1) };
    }

    untilFirstSemicolon(loc: RawLocation | undefined): RawLocation | undefined {
        const semicolon = loc ? this.text.indexOf(';', loc.start.offset) : -1;
        if (!loc || semicolon === -1) {
            return loc;
        }

        return { ...loc, end: this.positionAt(semicolon + 1) };
    }

    withoutAttributes({ loc, attrGroups = [] }: RawNode): RawLocation | undefined {
        const attributesEnd: RawPosition | undefined = attrGroups[attrGroups.length - 1]?.loc?.end;
        if (!loc || attributesEnd?.offset === undefined) {
            return loc;
        }

        const attributesLength = attributesEnd.offset - loc.start.offset;
        if (attributesLength < 0) {
            return loc;
        }

        const rest = (loc.source ?? '').slice(attributesLength);
        const skipped = rest.match(SPACES_AND_COMMENTS)?.[0] ?? '';

        return { ...loc, start: moveOver(skipped, attributesEnd) };
    }

    private positionAt(offset: number): RawPosition {
        const lineStarts = this.findLineStarts();
        let first = 0;
        let last = lineStarts.length - 1;
        while (first < last) {
            const middle = Math.ceil((first + last) / 2);
            if (lineStarts[middle] <= offset) {
                first = middle;
            } else {
                last = middle - 1;
            }
        }

        return { line: first + 1, column: offset - lineStarts[first], offset };
    }

    private findLineStarts(): number[] {
        this.lineStarts ??= [
            0,
            ...[...this.text.matchAll(/\n/g)].map((lineBreak) => lineBreak.index + 1),
        ];

        return this.lineStarts;
    }
}

function moveOver(text: string, from: RawPosition): RawPosition {
    const lines = text.split('\n');
    const lastLine = lines[lines.length - 1];

    return {
        line: from.line + lines.length - 1,
        column: lines.length > 1 ? lastLine.length : from.column + text.length,
        offset: from.offset + text.length,
    };
}
