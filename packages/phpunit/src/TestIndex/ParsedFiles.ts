import { createHash } from 'node:crypto';
import type { ParseResult } from '../TestParser/ParseResult';

type ParsedFile = { fingerprint: string; result: ParseResult };

const fingerprintOf = (text: string) => createHash('sha1').update(text).digest('hex');

export class ParsedFiles {
    private listed = new Map<string, ParsedFile>();
    private listedBefore = new Map<string, ParsedFile>();

    startAgain(): void {
        this.listedBefore = this.listed;
        this.listed = new Map();
    }

    resultOf(
        key: string,
        text: string,
        parse: () => ParseResult | undefined,
    ): ParseResult | undefined {
        const fingerprint = fingerprintOf(text);
        const known = this.listed.get(key) ?? this.listedBefore.get(key);
        const result = known?.fingerprint === fingerprint ? known.result : parse();
        if (result) {
            this.listed.set(key, { fingerprint, result });
        }

        return result;
    }
}
