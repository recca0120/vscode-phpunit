import { beforeEach, describe, expect, it } from 'vitest';
import { TeamcityEvent, type TestFailed } from '.';
import { TestOutputParser } from './TestOutputParser';

const { testStarted, testFinished, testFailed, testSuiteStarted, testSuiteFinished } =
    TeamcityEvent;

describe('TestOutputParser on #[Repeat] and #[Retry] of PHPUnit 13', () => {
    const test = 'Repeat (Tests\\Repeat)::Example';
    let parser: TestOutputParser;
    beforeEach(() => {
        parser = new TestOutputParser();
    });

    const line = (event: string, name: string, attributes = '') =>
        `##teamcity[${event} name='${name}'${attributes} flowId='1']`;
    const hint = (name: string) =>
        ` locationHint='php_qn:///srv/tests/RepeatTest.php::\\Tests\\RepeatTest::${name}'`;
    const start = (name: string) => line('testStarted', name, hint(name));
    const finish = (name: string) => line('testFinished', name, " duration='0'");
    const fail = (name: string, message: string) =>
        line('testFailed', name, ` message='${message}' details='' duration='0'`);
    const ignore = (name: string) =>
        line('testIgnored', name, " message='Remaining repetition skipped' duration='0'");
    const suite = (name: string, ...lines: string[]) => [
        line('testSuiteStarted', name, hint('test_example')),
        ...lines,
        line('testSuiteFinished', name),
    ];

    const resultsOf = (lines: string[]) =>
        lines
            .map((text) => parser.parse(text) as TestFailed | undefined)
            .filter((result) => !!result)
            .map(({ event, id, name }) => [event, id, name]);

    it('gives every repetition the id and the name of the test', () => {
        const [first, second] = [1, 2].map((n) => `test_example (repetition ${n} of 2)`);

        expect(
            resultsOf(
                suite(
                    'Tests\\RepeatTest::test_example',
                    start(first),
                    finish(first),
                    start(second),
                    finish(second),
                ),
            ),
        ).toEqual([
            [testSuiteStarted, test, 'Tests\\RepeatTest::test_example'],
            [testStarted, test, 'test_example'],
            [testFinished, test, 'test_example'],
            [testStarted, test, 'test_example'],
            [testFinished, test, 'test_example'],
        ]);
    });

    it('keeps the failure when a later repetition passes or is not run', () => {
        const [first, second, third] = [1, 2, 3].map((n) => `test_example (repetition ${n} of 3)`);

        expect(
            resultsOf(
                suite(
                    'Tests\\RepeatTest::test_example',
                    start(first),
                    fail(first, 'first'),
                    finish(first),
                    start(second),
                    finish(second),
                    ignore(third),
                ),
            ),
        ).toEqual([
            [testSuiteStarted, test, 'Tests\\RepeatTest::test_example'],
            [testStarted, test, 'test_example'],
            [testFailed, test, 'test_example'],
        ]);
    });

    it('reports the last attempt as the result of a retried test', () => {
        const attempt = 'test_example (attempt 2 of 2)';

        expect(
            resultsOf(
                suite(
                    'Tests\\RepeatTest::test_example',
                    start(attempt),
                    fail(attempt, 'last'),
                    finish(attempt),
                ),
            ),
        ).toEqual([
            [testSuiteStarted, test, 'Tests\\RepeatTest::test_example'],
            [testStarted, test, 'test_example'],
            [testFailed, test, 'test_example'],
        ]);
    });

    it('does not carry the failure of one data set over to the next one', () => {
        const [one, two] = ['one', 'two'].map((key) => `test_example with data set "${key}"`);
        const repetition = (name: string, n: number) => `${name} (repetition ${n} of 2)`;

        expect(
            resultsOf([
                line('testSuiteStarted', 'test_example', hint('test_example')),
                ...suite(
                    'Tests\\RepeatTest::test_example#one',
                    start(repetition(one, 1)),
                    fail(repetition(one, 1), 'one'),
                    finish(repetition(one, 1)),
                    ignore(repetition(one, 2)),
                ),
                ...suite(
                    'Tests\\RepeatTest::test_example#two',
                    start(repetition(two, 1)),
                    finish(repetition(two, 1)),
                ),
                line('testSuiteFinished', 'test_example'),
            ]).filter(([event]) => event !== testStarted && event !== testSuiteStarted),
        ).toEqual([
            [testFailed, `${test} with data set "one"`, one],
            [testSuiteFinished, test, 'Tests\\RepeatTest::test_example#one'],
            [testFinished, `${test} with data set "two"`, two],
            [testSuiteFinished, test, 'Tests\\RepeatTest::test_example#two'],
            [testSuiteFinished, test, 'test_example'],
        ]);
    });
});
