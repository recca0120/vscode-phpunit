import { describe, expect, it } from 'vitest';
import { pestProject } from '../../test-support/fixtures';
import { givenCommand } from '../../test-support/testCommand';
import { OutputLineParser } from '../TestOutput/OutputLineParser';
import { TestOutputParser } from '../TestOutput/TestOutputParser';
import { TeamcityEvent, type TestFailed } from '../TestOutput/types';
import { finalizeResult } from './finalizeResult';

describe('finalizeResult', () => {
    it('maps only whole path segments back to the local path', () => {
        const command = givenCommand(
            { command: 'docker exec app', paths: { '/Users/me/app': '/var/www' } },
            '/Users/me/app',
        );

        const result = finalizeResult(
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

            const result = finalizeResult(failed, command.paths) as TestFailed;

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

            const result = finalizeResult(failed, command.paths) as TestFailed;

            expect(result.id).toBe('tests/Feature/ExampleTest.php::it fails');
            expect(result.locationHint).toBe('pest_qn://tests/Feature/ExampleTest.php::it fails');
        });

        it('keeps a relative path as printed when no file exists for it', () => {
            const command = givenCommand({}, pestProject(''));
            const failed = parsePestFailure('at tests/Feature/MissingTest.php:4');

            const result = finalizeResult(failed, command.paths) as TestFailed;

            expect(result.details).toEqual([{ file: 'tests/Feature/MissingTest.php', line: 4 }]);
        });

        it('leaves absolute paths without a display path', () => {
            const command = givenCommand({}, pestProject(''));
            const file = pestProject('tests/Feature/ExampleTest.php');
            const failed = parsePestFailure(`${file}:4`);

            const result = finalizeResult(failed, command.paths) as TestFailed;

            expect(result.details).toEqual([{ file, line: 4 }]);
        });
    });
});

describe('finalizeResult failure analysis', () => {
    const { paths } = givenCommand({});
    const analyze = (failed: Partial<TestFailed>) =>
        finalizeResult(
            { event: TeamcityEvent.testFailed, ...failed } as TestFailed,
            paths,
        ) as TestFailed;

    describe('category', () => {
        const categoryOf = (message: string) => analyze({ message, details: [] }).category;

        it.each([
            ['PHPUnit 9 exception', 'RuntimeException : boom'],
            ['PHPUnit 9 namespaced exception', 'App\\Tests\\DomainFailure : bad state'],
            ['PHPUnit 9 PHP error', 'Error : Call to a member function method() on null'],
            ['PHPUnit 10+ and Pest exception', 'RuntimeException: boom'],
            ['PHPUnit 10+ namespaced exception', 'App\\Tests\\DomainFailure: bad state'],
            ['PHPUnit 10+ and Pest PHP error', 'Error: Call to a member function method() on null'],
            ['an exception without a message', 'Exception'],
            ['a namespaced exception without a message', 'App\\Tests\\DomainException'],
            ['a PHP error without a message', 'TypeError'],
        ])('takes a %s for an error', (_kind, message) => {
            expect(categoryOf(message)).toBe('error');
        });

        it.each([
            ['a failed assertion', 'Failed asserting that 2 is identical to 1.'],
            [
                'a failed assertion with a message',
                'Config: missing key\nFailed asserting that false is true.',
            ],
            ['an explicit fail()', 'plain reason'],
            ['an explicit fail() with a single word', 'Boom'],
        ])('takes %s for a failure', (_kind, message) => {
            expect(categoryOf(message)).toBe('failure');
        });

        it('takes a test without assertions for risky', () => {
            expect(categoryOf('This test did not perform any assertions')).toBe('risky');
        });
    });

    describe('location and stack trace', () => {
        const testFile = '/U1/BACKEND/tests/TestCase/Controller/CmsPagesControllerTest.php';
        const traitFile =
            '/U1/BACKEND/vendor/cakephp/cakephp/src/TestSuite/IntegrationTestTrait.php';
        const failedInTrait = `##teamcity[testFailed name='testAddPost' message='Failed asserting that |'Der Eintrag wurde gespeichert.|' is in |'flash|' message.' details=' ${traitFile}:1177|n ${testFile}:169|n ' duration='247' flowId='3654']`;
        const failed = () => new OutputLineParser().parse(failedInTrait) as TestFailed;
        const locationOf = (result: TestFailed) => ({
            location: result.location,
            stackTrace: result.stackTrace,
        });

        it('points at the line of the test file and keeps the other frames as the stack trace', () => {
            expect(locationOf(analyze({ ...failed(), file: testFile }))).toEqual({
                location: { file: testFile, line: 169 },
                stackTrace: [{ file: traitFile, line: 1177 }],
            });
        });

        it('keeps every frame as the stack trace when none is in the test file', () => {
            expect(
                locationOf(analyze({ ...failed(), file: '/U1/BACKEND/tests/OtherTest.php' })),
            ).toEqual({
                location: undefined,
                stackTrace: [
                    { file: traitFile, line: 1177 },
                    { file: testFile, line: 169 },
                ],
            });
        });

        it('has neither a location nor a stack trace without frames', () => {
            expect(locationOf(analyze({ ...failed(), file: testFile, details: [] }))).toEqual({
                location: undefined,
                stackTrace: [],
            });
        });

        it('has neither a location nor a stack trace when the test file is unknown', () => {
            expect(locationOf(analyze({ ...failed(), file: undefined }))).toEqual({
                location: undefined,
                stackTrace: [],
            });
        });
    });
});
