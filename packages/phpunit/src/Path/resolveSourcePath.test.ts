import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveSourcePath } from './resolveSourcePath';

const existing =
    (...files: string[]) =>
    (file: string) =>
        files.includes(file);

describe('resolveSourcePath', () => {
    it('keeps a posix absolute path', () => {
        expect(resolveSourcePath('/project/tests/FooTest.php', ['/other'], existing())).toBe(
            '/project/tests/FooTest.php',
        );
    });

    it('keeps a windows absolute path', () => {
        expect(resolveSourcePath('C:\\project\\tests\\FooTest.php', ['/other'], existing())).toBe(
            'C:\\project\\tests\\FooTest.php',
        );
    });

    it('keeps an empty path', () => {
        expect(resolveSourcePath('', ['/project'], existing())).toBe('');
    });

    it('resolves a relative path against the base holding the file', () => {
        expect(
            resolveSourcePath(
                'tests/Feature/SomeTest.php',
                ['/project', '/workspace'],
                existing(join('/workspace', 'tests/Feature/SomeTest.php')),
            ),
        ).toBe(join('/workspace', 'tests/Feature/SomeTest.php'));
    });

    it('prefers the first base that holds the file', () => {
        expect(
            resolveSourcePath(
                'tests/Feature/SomeTest.php',
                ['/project', '/workspace'],
                existing(
                    join('/project', 'tests/Feature/SomeTest.php'),
                    join('/workspace', 'tests/Feature/SomeTest.php'),
                ),
            ),
        ).toBe(join('/project', 'tests/Feature/SomeTest.php'));
    });

    it('keeps a relative path when no base holds the file', () => {
        expect(
            resolveSourcePath('tests/Feature/SomeTest.php', ['/project', '/workspace'], existing()),
        ).toBe('tests/Feature/SomeTest.php');
    });

    it('keeps a relative path when there is no base', () => {
        expect(resolveSourcePath('tests/Feature/SomeTest.php', [], existing())).toBe(
            'tests/Feature/SomeTest.php',
        );
    });
});
