import { describe, expect, it } from 'vitest';
import { TestOutputParser } from './TestOutputParser';

const first = `##teamcity[testFinished name='test_from_shared_trait' duration='1' flowId='38870']`;
const second = `##teamcity[testFinished name='test_description' duration='5' flowId='38872']`;
const third = `##teamcity[testStarted name='test_other' flowId='38872']`;

describe('TestOutputParser with a line that a parallel worker had only half written', () => {
    const restore = (...lines: string[]) => {
        const parser = new TestOutputParser();

        return lines.flatMap((line) => parser.restoreLines(line));
    };

    it.each([
        ['between two attributes', first.indexOf(' flowId')],
        ['inside a value', first.indexOf('shared')],
        ['before the closing bracket', first.length - 1],
        ['inside ##teamcity', 5],
    ])('joins a line that was cut %s', (_, at) => {
        expect(restore(`${first.slice(0, at)}${second}`, third, first.slice(at))).toEqual([
            second,
            third,
            first,
        ]);
    });

    it('separates two whole lines when only the line break came late', () => {
        expect(restore(`${first}${second}`, '', third)).toEqual([first, second, '', third]);
    });

    it('joins the cut lines of two workers', () => {
        const at = first.indexOf(' flowId');
        const other = second.indexOf('description');

        expect(
            restore(
                `${first.slice(0, at)}${third}`,
                `${second.slice(0, other)}${third}`,
                second.slice(other),
                first.slice(at),
            ),
        ).toEqual([third, third, second, first]);
    });

    it.each([
        ['output that a test printed before the line', `printed${second}`],
        ['output that is not TeamCity', 'Tests: 1 passed'],
        [
            'a failure message that mentions ##teamcity[',
            `##teamcity[testFailed name='a' message='##teamcity|[x|]' details='' flowId='1']`,
        ],
    ])('leaves %s as it is', (_, line) => {
        expect(restore(line)).toEqual([line]);
    });

    it('does not join output that does not complete the cut line', () => {
        const at = first.indexOf(' flowId');

        expect(restore(`${first.slice(0, at)}${second}`, '[printed]', first.slice(at))).toEqual([
            second,
            '[printed]',
            first,
        ]);
    });

    describe('when the lines of two workers are cut at the same time', () => {
        const suite = `##teamcity[testSuiteStarted name='Tests\\ExampleTest' locationHint='php_qn://tests/ExampleTest.php::\\Tests\\ExampleTest' flowId='30196']`;
        const started = `##teamcity[testStarted name='test_example' locationHint='php_qn://tests/ExampleTest.php::\\Tests\\ExampleTest::test_example' flowId='30192']`;
        const ignored = `##teamcity[testIgnored name='test_todo' message='__TODO__' duration='0' flowId='41863']`;
        const finished = `##teamcity[testFinished name='test_example' duration='14' flowId='30192']`;
        const suiteFinished = `##teamcity[testSuiteFinished name='Tests\\ExampleTest' flowId='30196']`;
        const cut = (line: string, attribute: string): [string, string] => {
            const at = line.indexOf(` ${attribute}=`);

            return [line.slice(0, at), line.slice(at)];
        };

        it('does not give a line the end of another kind of line', () => {
            const [suiteHead, suiteTail] = cut(suite, 'locationHint');
            const [ignoredHead, ignoredTail] = cut(ignored, 'message');

            expect(
                restore(`${suiteHead}${third}`, `${ignoredHead}${third}`, ignoredTail, suiteTail),
            ).toEqual([third, third, ignored, suite]);
        });

        it('separates a cut line from the end of another one behind it', () => {
            const [suiteHead, suiteTail] = cut(suite, 'name');
            const [startedHead, startedTail] = cut(started, 'locationHint');

            expect(
                restore(`${suiteHead}${third}`, `${startedHead}${suiteTail}`, startedTail),
            ).toEqual([third, suite, started]);
        });

        it('separates a cut line from the closing bracket of another one behind it', () => {
            const [startedHead, startedTail] = cut(started, 'flowId');

            expect(
                restore(`${finished.slice(0, -1)}${third}`, `${startedHead}]`, startedTail),
            ).toEqual([third, finished, started]);
        });

        it('separates two cut lines in front of a whole one', () => {
            const [suiteHead, suiteTail] = cut(suite, 'locationHint');
            const [finishedHead, finishedTail] = cut(finished, 'duration');

            expect(restore(`${suiteHead}${finishedHead}${third}`, finishedTail, suiteTail)).toEqual(
                [third, finished, suite],
            );
        });

        it('joins a line that was cut twice', () => {
            const [head, rest] = cut(started, 'name');
            const [middle, tail] = cut(rest, 'locationHint');

            expect(restore(`${head}${third}`, `${middle}${second}`, tail)).toEqual([
                third,
                second,
                started,
            ]);
        });

        it('does not join a line with the end of a worker that wrote other lines since', () => {
            const [suiteHead, suiteTail] = cut(suiteFinished, 'flowId');
            const [otherHead, otherTail] = cut(suiteFinished.replace('30196', '38872'), 'flowId');

            expect(
                restore(`${suiteHead}${third}`, `${otherHead}${first}`, otherTail, suiteTail),
            ).toEqual([third, first, suiteFinished.replace('30196', '38872'), suiteFinished]);
        });
    });
});
