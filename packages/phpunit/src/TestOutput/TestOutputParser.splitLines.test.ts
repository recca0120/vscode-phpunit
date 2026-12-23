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
});
