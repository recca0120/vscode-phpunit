import { expect } from 'vitest';
import type { OutputParser } from '../src/TestOutput/OutputParser';

export const expectParsedBy =
    (parser: OutputParser) => (content: string, expected: Record<string, unknown> | undefined) => {
        const actual = parser.parse(content);

        if (expected === undefined) {
            expect(actual).toBeUndefined();
        } else {
            expect(actual).toEqual(expect.objectContaining(expected));
        }
    };
