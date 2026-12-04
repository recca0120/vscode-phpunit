import { describe, expect, it } from 'vitest';
import { parseArgumentGroups, parseArgv } from './arguments';

const parse = (parameters: string[], excludes: string[]) =>
    parseArgumentGroups([parameters], excludes);

describe('arguments', () => {
    describe('parseArgv', () => {
        it('should split simple args', () => {
            expect(parseArgv('php vendor/bin/phpunit --filter=test_passed')).toEqual([
                'php',
                'vendor/bin/phpunit',
                '--filter=test_passed',
            ]);
        });

        it('should keep double-quoted content as single token and strip quotes', () => {
            expect(parseArgv('ssh -i key "cd /app; php test"')).toEqual([
                'ssh',
                '-i',
                'key',
                'cd /app; php test',
            ]);
        });

        it('should keep single-quoted content as single token and strip quotes', () => {
            expect(
                parseArgv(
                    "php vendor/bin/phpunit '--filter=^.*::(test_passed)( with data set .*)?$'",
                ),
            ).toEqual([
                'php',
                'vendor/bin/phpunit',
                '--filter=^.*::(test_passed)( with data set .*)?$',
            ]);
        });

        it('should handle empty string', () => {
            expect(parseArgv('')).toEqual([]);
        });
    });

    describe('parseArgumentGroups', () => {
        it('should parse long option with =', () => {
            expect(parse(['--configuration=/app/phpunit.xml'], [])).toEqual([
                '--configuration=/app/phpunit.xml',
            ]);
        });

        it('should parse long option with space value', () => {
            expect(parse(['--configuration', '/app/phpunit.xml'], [])).toEqual([
                '--configuration=/app/phpunit.xml',
            ]);
        });

        it('should parse boolean flag', () => {
            expect(parse(['--verbose'], [])).toEqual(['--verbose']);
        });

        it('should parse short option with alias expansion', () => {
            expect(parse(['-c', '/app/phpunit.xml'], [])).toEqual([
                '--configuration=/app/phpunit.xml',
            ]);
        });

        it('should parse short option without alias', () => {
            expect(parse(['-v'], [])).toEqual(['-v']);
        });

        it('should exclude specified options', () => {
            expect(
                parse(['--teamcity', '--colors=always', '--verbose'], ['teamcity', 'colors']),
            ).toEqual(['--verbose']);
        });

        it('should exclude option with space value', () => {
            expect(parse(['--colors', 'never', '--verbose'], ['colors'])).toEqual(['--verbose']);
        });

        it('should exclude aliased short option', () => {
            expect(parse(['-c', '/app/phpunit.xml', '--verbose'], ['configuration'])).toEqual([
                '--verbose',
            ]);
        });

        it('should treat non-dash token after flag as its value', () => {
            expect(parse(['--filter', 'test_passed'], [])).toEqual(['--filter=test_passed']);
        });

        it('should put options before positionals', () => {
            expect(parse(['/path/to/test.php', '--verbose'], [])).toEqual([
                '--verbose',
                '/path/to/test.php',
            ]);
        });

        it('should strip single quotes from option values', () => {
            expect(parse(["'--filter=test_passed'"], [])).toEqual(['--filter=test_passed']);
        });

        it('should strip double quotes from option values', () => {
            expect(parse(['"--filter=test_passed"'], [])).toEqual(['--filter=test_passed']);
        });

        it('should strip single quotes from value after =', () => {
            expect(parse(["--filter='^.*::(test_passed)( with data set .*)?$'"], [])).toEqual([
                '--filter=^.*::(test_passed)( with data set .*)?$',
            ]);
        });

        it('should strip double quotes from value after =', () => {
            expect(parse(['--filter="^.*::(test_passed)( with data set .*)?$"'], [])).toEqual([
                '--filter=^.*::(test_passed)( with data set .*)?$',
            ]);
        });

        it('should join multiple parameters', () => {
            expect(parse(['-c /app/phpunit.xml', '--verbose'], ['configuration'])).toEqual([
                '--verbose',
            ]);
        });

        it('should decode URI-encoded positionals', () => {
            expect(parse(['tests%2FUnit'], [])).toEqual(['tests/Unit']);
        });
    });
});
