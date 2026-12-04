import { spawn } from 'node:child_process';
import { describe, expect, it, type Mock, vi } from 'vitest';
import { phpUnitProject } from '../../test-support/fixtures';
import { givenCommand } from '../../test-support/testCommand';
import type { TestFailed } from '../TestOutput';
import { TestRunner } from './TestRunner';
import { TestRunnerEvent } from './TestRunnerEvent';

vi.mock('child_process', async () => {
    const actual = await vi.importActual<typeof import('child_process')>('child_process');
    return { ...actual, spawn: vi.fn(actual.spawn) };
});

const fakeSpawn = (lines: string[]) => {
    (spawn as Mock).mockReturnValue({
        stdout: {
            on: vi.fn().mockImplementation((event, fn: (data: string) => void) => {
                if (event === 'data') {
                    for (const line of lines) {
                        fn(`${line}\n`);
                    }
                }
            }),
        },
        stderr: { on: vi.fn() },
        on: vi.fn().mockImplementation((event, callback: (code: number) => void) => {
            if (event === 'close') {
                callback(1);
            }
        }),
    });
};

const runFailure = async (
    file: string,
    message: string,
    frames: string[],
    configuration: Record<string, unknown> = {},
) => {
    const details = frames.map((frame) => ` ${frame}|n`).join('');
    fakeSpawn([
        `##teamcity[testStarted name='test_a' locationHint='php_qn://${file}::\\Tests\\FooTest::test_a' flowId='1']`,
        `##teamcity[testFailed name='test_a' message='${message}' details='${details} ' duration='1' flowId='1']`,
        "##teamcity[testFinished name='test_a' duration='1' flowId='1']",
    ]);
    const failures: TestFailed[] = [];
    const runner = new TestRunner();
    runner.on(TestRunnerEvent.result, (result) => {
        if ('event' in result && result.event === 'testFailed') {
            failures.push(result as TestFailed);
        }
    });

    await runner.run(givenCommand(configuration)).run();

    return failures[0];
};

describe('TestRunner failure analysis', () => {
    const testFile = phpUnitProject('tests/FooTest.php');
    const traitFile = phpUnitProject('vendor/acme/src/Trait.php');

    it('classifies a failed assertion as a failure and locates it in the test file', async () => {
        const failed = await runFailure(testFile, 'Failed asserting that false is true.', [
            `${traitFile}:10`,
            `${testFile}:7`,
        ]);

        expect(failed).toMatchObject({
            category: 'failure',
            location: { file: testFile, line: 7 },
            stackTrace: [{ file: traitFile, line: 10 }],
        });
    });

    it('classifies a thrown exception as an error', async () => {
        const failed = await runFailure(testFile, 'RuntimeException: boom', [`${testFile}:7`]);

        expect(failed.category).toBe('error');
    });

    it('classifies a test without assertions as risky', async () => {
        const failed = await runFailure(testFile, 'This test did not perform any assertions', []);

        expect(failed).toMatchObject({ category: 'risky', stackTrace: [] });
        expect(failed.location).toBeUndefined();
    });

    it('reports the location and the stack trace as local paths when the runner is remote', async () => {
        const failed = await runFailure(
            '/var/www/tests/FooTest.php',
            'Failed asserting that false is true.',
            ['/var/www/vendor/acme/src/Trait.php:10', '/var/www/tests/FooTest.php:7'],
            { paths: { [phpUnitProject('')]: '/var/www' } },
        );

        expect(failed).toMatchObject({
            location: { file: phpUnitProject('tests/FooTest.php'), line: 7 },
            stackTrace: [{ file: phpUnitProject('vendor/acme/src/Trait.php'), line: 10 }],
        });
    });
});
