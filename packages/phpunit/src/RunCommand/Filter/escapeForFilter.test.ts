import { describe, expect, it } from 'vitest';
import { escapeForFilter } from './escapeForFilter';

describe('escapeForFilter', () => {
    it('test /** with comment */ should do', () => {
        const input = 'test /** with comment */ should do';
        const expected = 'test /\\*\\* with comment \\*/ should do';
        expect(escapeForFilter(input)).toEqual(expected);
    });

    it('ensures the given closures reports the correct class name and suggests the [pest()] function', () => {
        const input =
            'ensures the given closures reports the correct class name and suggests the [pest()] function';
        const expected =
            'ensures the given closures reports the correct class name and suggests the \\[pest\\(\\)\\] function';
        expect(escapeForFilter(input)).toEqual(expected);
    });
});
