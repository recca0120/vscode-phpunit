import { describe, expect, it } from 'vitest';
import { pestProject } from '../../test-support/fixtures';
import { givenCommand } from '../../test-support/testCommand';
import { OutputLineParser } from '../TestOutput/OutputLineParser';
import { TestOutputParser } from '../TestOutput/TestOutputParser';
import { TeamcityEvent, type TestFailed } from '../TestOutput/types';
import { toLocalResult } from './toLocalResult';

describe('toLocalResult', () => {
    it('maps only whole path segments back to the local path', () => {
        const command = givenCommand(
            { command: 'docker exec app', paths: { '/Users/me/app': '/var/www' } },
            '/Users/me/app',
        );

        const result = toLocalResult(
            {
                event: TeamcityEvent.testFailed,
                name: 'test_a',
                flowId: 1,
                id: 'Tests\\FooTest::test_a',
                file: '/var/www/tests/FooTest.php',
                locationHint: 'php_qn:///var/www/tests/FooTest.php::\\Tests\\FooTest::test_a',
                message: '',
                details: [
                    { file: '/var/www/tests/FooTest.php', line: 7 },
                    { file: '/var/www-shared/src/Helper.php', line: 3 },
                ],
                duration: 0,
            } as TestFailed,
            command.paths,
        );

        expect(result).toMatchObject({
            file: '/Users/me/app/tests/FooTest.php',
            details: [
                { file: '/Users/me/app/tests/FooTest.php', line: 7 },
                { file: '/var/www-shared/src/Helper.php', line: 3 },
            ],
        });
    });
    describe('relative paths printed by Pest', () => {
        const parsePestFailure = (details: string) => {
            const parser = new TestOutputParser(new OutputLineParser(pestProject('')));
            parser.parse(
                "##teamcity[testStarted name='it fails' locationHint='pest_qn://tests/Feature/ExampleTest.php::it fails' flowId='1']",
            );

            parser.parse(
                `##teamcity[testFailed name='it fails' message='Exception' details='${details}' flowId='1']`,
            );

            return parser.parse(
                "##teamcity[testFinished name='it fails' duration='1' flowId='1']",
            ) as TestFailed;
        };

        it('resolves file and details to local absolute paths and keeps the printed path for display', () => {
            const command = givenCommand({}, pestProject(''));
            const failed = parsePestFailure(
                'at src/Calculator.php:21|nat tests/Feature/ExampleTest.php:4',
            );

            const result = toLocalResult(failed, command.paths) as TestFailed;

            expect(result.file).toBe(pestProject('tests/Feature/ExampleTest.php'));
            expect(result.displayFile).toBe('tests/Feature/ExampleTest.php');
            expect(result.details).toEqual([
                {
                    file: pestProject('src/Calculator.php'),
                    line: 21,
                    displayFile: 'src/Calculator.php',
                },
                {
                    file: pestProject('tests/Feature/ExampleTest.php'),
                    line: 4,
                    displayFile: 'tests/Feature/ExampleTest.php',
                },
            ]);
        });

        it('keeps the id and the locationHint as printed', () => {
            const command = givenCommand({}, pestProject(''));
            const failed = parsePestFailure('at tests/Feature/ExampleTest.php:4');

            const result = toLocalResult(failed, command.paths) as TestFailed;

            expect(result.id).toBe('tests/Feature/ExampleTest.php::it fails');
            expect(result.locationHint).toBe('pest_qn://tests/Feature/ExampleTest.php::it fails');
        });

        it('keeps a relative path as printed when no file exists for it', () => {
            const command = givenCommand({}, pestProject(''));
            const failed = parsePestFailure('at tests/Feature/MissingTest.php:4');

            const result = toLocalResult(failed, command.paths) as TestFailed;

            expect(result.details).toEqual([{ file: 'tests/Feature/MissingTest.php', line: 4 }]);
        });

        it('leaves absolute paths without a display path', () => {
            const command = givenCommand({}, pestProject(''));
            const file = pestProject('tests/Feature/ExampleTest.php');
            const failed = parsePestFailure(`${file}:4`);

            const result = toLocalResult(failed, command.paths) as TestFailed;

            expect(result.details).toEqual([{ file, line: 4 }]);
        });
    });
});
