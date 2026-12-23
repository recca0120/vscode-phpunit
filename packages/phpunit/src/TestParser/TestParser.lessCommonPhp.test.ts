import { beforeAll, describe, expect, it } from 'vitest';
import { pestProject, phpUnitProject } from '../../test-support/fixtures';
import { parsers } from '../../test-support/parsers';
import { findTest, parseTestFile } from '../../test-support/parsing';
import { initTreeSitter } from '../Interpreter/AstParser/TreeSitter/TreeSitterParser';

beforeAll(async () => initTreeSitter());

describe.each(parsers)('TestParser on less common PHP (%s)', (_name, createParser) => {
    const pestTests = (content: string) =>
        parseTestFile(
            content,
            pestProject('tests/Fixtures/ExampleTest.php'),
            pestProject(''),
            createParser(),
        );
    const datasetOf = (content: string, id: string) =>
        findTest(pestTests(content), id)?.annotations?.dataset;
    const phpUnitTest = (body: string) =>
        findTest(
            parseTestFile(
                `<?php
use PHPUnit\\Framework\\TestCase;

class CounterTest extends TestCase
{
    /** @dataProvider rows */
    public function test_count($number) {}

    public static function rows()
    {
        ${body}
    }
}
`,
                phpUnitProject('tests/CounterTest.php'),
                phpUnitProject(''),
                createParser(),
            ),
            'test_count',
        );

    it('names a test whose description is written with escape codes', () => {
        const content = `<?php

it("says \\u{4f60}\\x41\\102", function () {});
`;

        expect(findTest(pestTests(content), 'it says 你AB')?.label).toBe('it says 你AB');
    });

    it('numbers equal rows of a dataset', () => {
        const content = `<?php

it('repeats', function (int $a) {})->with([[1], [1], [2]]);
`;

        expect(datasetOf(content, 'it repeats')).toEqual([
            'data set "(1)" #1',
            'data set "(1)" #2',
            'data set "(2)"',
        ]);
    });

    it('lists the readable dataset alone when the other one cannot be read', () => {
        const content = `<?php

it('mixes', function ($a, $b) {})->with([1, 2])->with(fn () => rowsFromDatabase());
`;

        expect(datasetOf(content, 'it mixes')).toEqual(['data set "(1)"', 'data set "(2)"']);
    });

    it('lists no rows for a nested array with an object in it', () => {
        const content = `<?php

it('nests', function ($a) {})->with([[[new stdClass()]]]);
`;

        expect(datasetOf(content, 'it nests')).toBeUndefined();
    });

    it('keeps the first reason and the groups in the order they are written', () => {
        const content = `<?php

it('waits', function () {})->group('slow')->skip('first')->group('db', 'net')->skip('second');
`;

        expect(findTest(pestTests(content), 'it waits')?.annotations).toMatchObject({
            skipped: true,
            skipReason: 'first',
            group: ['slow', 'db', 'net'],
        });
    });

    it('skips over statements in a describe that are not tests', () => {
        const content = `<?php

describe('cart', function () {
    $price = 10;
    return;
    it('adds', function () {});
});
`;

        expect(
            pestTests(content)
                .map(({ methodName }) => methodName)
                .filter(Boolean),
        ).toEqual(['`cart`', '`cart` → it adds']);
    });

    it.each([
        ['counts up before each round', 'for ($i = 1; $i <= 2; ++$i) { yield "row $i" => [$i]; }'],
        ['counts down before each round', 'for ($i = 2; $i > 0; --$i) { yield "row $i" => [$i]; }'],
        ['has no braces', 'for ($i = 1; $i <= 2; $i++) yield "row $i" => [$i];'],
        ['ends with endfor', 'for ($i = 1; $i <= 2; $i++): yield "row $i" => [$i]; endfor;'],
    ])('reads a for loop that %s', (_title, loop) => {
        expect([...(phpUnitTest(loop)?.annotations?.dataset ?? [])].sort()).toEqual([
            'data set "row 1"',
            'data set "row 2"',
        ]);
    });

    it('reads a foreach without braces', () => {
        const test = phpUnitTest(`foreach (['a', 'b'] as $name) yield $name => [$name];`);

        expect(test?.annotations?.dataset).toEqual(['data set "a"', 'data set "b"']);
    });

    it('reads the keys and the values of a foreach', () => {
        const test = phpUnitTest(`foreach (['a' => 1, 'b' => 2] as $key => $value) {
            yield $key . $value => [$value];
        }`);

        expect(test?.annotations?.dataset).toEqual(['data set "a1"', 'data set "b2"']);
    });

    it('lists no rows when an if outside a loop picks them', () => {
        const test = phpUnitTest(`if (false) {
            yield 'yes' => [1];
        } else {
            yield 'no' => [2];
        }`);

        expect(test?.annotations?.dataset).toBeUndefined();
    });

    it('starts a test below its attribute and the comment after it', () => {
        const content = `<?php
use PHPUnit\\Framework\\Attributes\\Test;
use PHPUnit\\Framework\\TestCase;

class NoteTest extends TestCase
{
    #[Test] // checks the note
    /* and more */
    public function reads_a_note() {}
}
`;
        const tests = parseTestFile(
            content,
            phpUnitProject('tests/NoteTest.php'),
            phpUnitProject(''),
            createParser(),
        );

        expect(findTest(tests, 'reads_a_note')).toMatchObject({
            start: { line: 9, character: 4 },
            end: { line: 9, character: 37 },
        });
    });

    it('lists nothing for a file that is not finished', () => {
        expect(pestTests('<?php')).toEqual([]);
    });
});
