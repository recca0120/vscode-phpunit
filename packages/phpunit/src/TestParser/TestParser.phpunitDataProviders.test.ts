import { beforeAll, describe, expect, it } from 'vitest';
import { phpUnitProject } from '../../test-support/fixtures';
import { parsers } from '../../test-support/parsers';
import { findTest, parseTestFile } from '../../test-support/parsing';
import type { AstParser } from '../Interpreter/AstParser/AstParser';
import { initTreeSitter } from '../Interpreter/AstParser/TreeSitter/TreeSitterParser';
import { TestType } from '../types';

const parse = (buffer: Buffer | string, file: string, astParser?: AstParser) =>
    parseTestFile(buffer, file, phpUnitProject(''), astParser);

beforeAll(async () => initTreeSitter());

describe.each(parsers)('TestParser on PHPUnit data providers (%s)', (_name, createParser) => {
    const givenTest = (file: string, content: string, id: string) =>
        findTest(parse(content, file, createParser()), id);

    describe('#[DataProviderClosure]', () => {
        const file = phpUnitProject('tests/ClosureProviderTest.php');
        const givenDataset = (attributes: string) =>
            givenTest(
                file,
                `<?php
namespace Tests;

use PHPUnit\\Framework\\Attributes\\DataProvider;
use PHPUnit\\Framework\\Attributes\\DataProviderClosure;
use PHPUnit\\Framework\\TestCase;

class ClosureProviderTest extends TestCase
{
    private const ROWS = ['c1' => [1], 'c2' => [2]];

    ${attributes}
    public function test_number(int $number): void
    {
        $this->assertGreaterThan(0, $number);
    }

    public static function rows(): array
    {
        return ['m1' => [1], [2]];
    }
}`,
                'test_number',
            )?.annotations?.dataset;

        it.each([
            [
                'an array',
                "#[DataProviderClosure(static function (): array { return ['one' => [1], [2]]; })]",
                ['data set "one"', 'data set #0'],
            ],
            [
                'a constant of the class',
                '#[DataProviderClosure(static function (): array { return self::ROWS; })]',
                ['data set "c1"', 'data set "c2"'],
            ],
            [
                'yields in a loop, with named arguments',
                '#[DataProviderClosure(closure: static function (): iterable { foreach ([1, 2] as $i) { yield "row $i" => [$i]; } }, validateArgumentCount: false)]',
                ['data set "row 1"', 'data set "row 2"'],
            ],
            [
                'rows after the ones of #[DataProvider]',
                "#[DataProviderClosure(static function (): array { return ['k' => [1], [5]]; })]\n    #[DataProvider('rows')]",
                ['data set "m1"', 'data set #0', 'data set "k"', 'data set #1'],
            ],
        ])('lists %s', (_, attributes, expected) => {
            expect(givenDataset(attributes)).toEqual(expected);
        });
    });

    describe('several providers on one method (#13)', () => {
        it('concatenates datasets from multiple providers', () => {
            const file = phpUnitProject('tests/MultiProviderTest.php');
            const content = `<?php
namespace Tests;

use PHPUnit\\Framework\\TestCase;

class MultiProviderTest extends TestCase
{
    /**
     * @dataProvider providerA
     * @dataProvider providerB
     */
    public function test_add(int $a, int $b, int $expected): void
    {
        $this->assertSame($expected, $a + $b);
    }

    public static function providerA(): array
    {
        return ['one plus one' => [1, 1, 2]];
    }

    public static function providerB(): array
    {
        return [[2, 3, 5]];
    }
}`;
            expect(givenTest(file, content, 'test_add')).toEqual(
                expect.objectContaining({
                    type: TestType.method,
                    id: 'Multi Provider (Tests\\MultiProvider)::Add',
                    label: 'test_add',
                    methodName: 'test_add',
                    annotations: {
                        dataProvider: ['providerA', 'providerB'],
                        dataset: ['data set "one plus one"', 'data set #0'],
                    },
                }),
            );
        });

        it('concatenates datasets from multiple #[DataProvider] attributes', () => {
            const file = phpUnitProject('tests/MultiAttrProviderTest.php');
            const content = `<?php
namespace Tests;

use PHPUnit\\Framework\\Attributes\\DataProvider;
use PHPUnit\\Framework\\TestCase;

class MultiAttrProviderTest extends TestCase
{
    #[DataProvider('providerA')]
    #[DataProvider('providerB')]
    public function test_add(int $a, int $b, int $expected): void
    {
        $this->assertSame($expected, $a + $b);
    }

    public static function providerA(): array
    {
        return ['one plus one' => [1, 1, 2]];
    }

    public static function providerB(): array
    {
        return [[2, 3, 5]];
    }
}`;
            expect(givenTest(file, content, 'test_add')).toEqual(
                expect.objectContaining({
                    type: TestType.method,
                    id: 'Multi Attr Provider (Tests\\MultiAttrProvider)::Add',
                    label: 'test_add',
                    methodName: 'test_add',
                    annotations: {
                        dataProvider: ['providerA', 'providerB'],
                        dataset: ['data set "one plus one"', 'data set #0'],
                    },
                }),
            );
        });

        it('continues integer data set numbering across multiple providers', () => {
            const file = phpUnitProject('tests/MultiProviderTest.php');
            const content = `<?php
namespace Tests;

use PHPUnit\\Framework\\TestCase;

class MultiProviderTest extends TestCase
{
    /**
     * @dataProvider providerA
     * @dataProvider providerB
     */
    public function test_add(int $a, int $b, int $expected): void
    {
        $this->assertSame($expected, $a + $b);
    }

    public static function providerA(): array
    {
        return [[1, 1, 2]];
    }

    public static function providerB(): array
    {
        return [[2, 3, 5]];
    }
}`;
            expect(givenTest(file, content, 'test_add')).toEqual(
                expect.objectContaining({
                    annotations: {
                        dataProvider: ['providerA', 'providerB'],
                        dataset: ['data set #0', 'data set #1'],
                    },
                }),
            );
        });

        it('provider with an unresolvable key has no static labels', () => {
            const file = phpUnitProject('tests/UnresolvableKeyTest.php');
            const content = `<?php
namespace Tests;

use PHPUnit\\Framework\\TestCase;

class UnresolvableKeyTest extends TestCase
{
    /**
     * @dataProvider provider
     */
    public function test_add(int $a): void
    {
        $this->assertSame($a, $a);
    }

    public static function provider(): array
    {
        return [PHP_VERSION => [1]];
    }
}`;
            expect(givenTest(file, content, 'test_add')).toEqual(
                expect.objectContaining({
                    annotations: { dataProvider: ['provider'] },
                }),
            );
        });

        it('provider with null and false keys casts them like PHP array keys', () => {
            const file = phpUnitProject('tests/CastKeyTest.php');
            const content = `<?php
namespace Tests;

use PHPUnit\\Framework\\TestCase;

class CastKeyTest extends TestCase
{
    /**
     * @dataProvider provider
     */
    public function test_add(int $a): void
    {
        $this->assertSame($a, $a);
    }

    public static function provider(): array
    {
        return [null => [1], false => [2]];
    }
}`;
            expect(givenTest(file, content, 'test_add')).toEqual(
                expect.objectContaining({
                    annotations: {
                        dataProvider: ['provider'],
                        dataset: ['data set ""', 'data set #0'],
                    },
                }),
            );
        });
    });

    describe('yield and loop providers', () => {
        it('labels a yield provider by its named keys', () => {
            const yieldFile = phpUnitProject('tests/DataProviderAnnotationTest.php');
            const yieldContent = `<?php
namespace Tests;

use Generator;
use PHPUnit\\Framework\\TestCase;

class DataProviderAnnotationTest extends TestCase
{
    /**
     * @dataProvider generatorProvider
     */
    public function test_generator_provider(int $a, int $b, int $expected): void
    {
        $this->assertSame($expected, $a + $b);
    }

    public static function generatorProvider(): Generator
    {
        yield 'yield one' => [1, 0, 1];
        yield 'yield two' => [0, 1, 1];
    }
}`;
            expect(givenTest(yieldFile, yieldContent, 'test_generator_provider')).toEqual(
                expect.objectContaining({
                    type: TestType.method,
                    id: 'Data Provider Annotation (Tests\\DataProviderAnnotation)::Generator provider',
                    label: 'test_generator_provider',
                    methodName: 'test_generator_provider',
                    annotations: {
                        dataProvider: ['generatorProvider'],
                        dataset: ['data set "yield one"', 'data set "yield two"'],
                    },
                }),
            );
        });

        it('numbers a yield provider without keys', () => {
            const yieldFile = phpUnitProject('tests/DataProviderAnnotationTest.php');
            const yieldContent = `<?php
namespace Tests;

use PHPUnit\\Framework\\TestCase;

class YieldNoKeyTest extends TestCase
{
    /**
     * @dataProvider numericProvider
     */
    public function test_numeric_yield(int $a, int $b, int $expected): void
    {
        $this->assertSame($expected, $a + $b);
    }

    public static function numericProvider()
    {
        yield [0, 0, 0];
        yield [0, 1, 1];
    }
}`;
            expect(givenTest(yieldFile, yieldContent, 'test_numeric_yield')).toEqual(
                expect.objectContaining({
                    type: TestType.method,
                    id: 'Yield No Key (Tests\\YieldNoKey)::Numeric yield',
                    label: 'test_numeric_yield',
                    methodName: 'test_numeric_yield',
                    annotations: {
                        dataProvider: ['numericProvider'],
                        dataset: ['data set #0', 'data set #1'],
                    },
                }),
            );
        });

        const givenProviderTest = (providerBody: string) => {
            const file = phpUnitProject('tests/LoopProviderTest.php');
            const content = `<?php
namespace Tests;

use PHPUnit\\Framework\\TestCase;

class LoopProviderTest extends TestCase
{
    /**
     * @dataProvider provider
     */
    public function test_loop(int $a): void
    {
        $this->assertSame($a, $a);
    }

    public static function provider(): iterable
    {
        ${providerBody}
    }
}`;
            return givenTest(file, content, 'test_loop');
        };

        it('for loop starting from a constant has no static labels', () => {
            expect(
                givenProviderTest('for ($i = START; $i < 2; $i++) { yield "case $i" => [$i]; }'),
            ).toEqual(expect.objectContaining({ annotations: { dataProvider: ['provider'] } }));
        });

        it('for loop bounded by a constant has no static labels', () => {
            expect(
                givenProviderTest('for ($i = 2; $i > LIMIT; $i--) { yield "case $i" => [$i]; }'),
            ).toEqual(expect.objectContaining({ annotations: { dataProvider: ['provider'] } }));
        });

        it('for loop with an unsupported update has no static labels', () => {
            expect(
                givenProviderTest('for ($i = 0; $i < 3; $i += 1) { yield "case $i" => [$i]; }'),
            ).toEqual(expect.objectContaining({ annotations: { dataProvider: ['provider'] } }));
        });

        it('for loop without a start, condition or update has no static labels', () => {
            expect(givenProviderTest('for (;;) { yield "case" => [1]; break; }')).toEqual(
                expect.objectContaining({ annotations: { dataProvider: ['provider'] } }),
            );
        });

        it('while loop bounded by a constant has no static labels', () => {
            expect(
                givenProviderTest('$i = 2; while ($i > LIMIT) { yield "case $i" => [$i]; $i--; }'),
            ).toEqual(expect.objectContaining({ annotations: { dataProvider: ['provider'] } }));
        });

        it('while loop counter assigned from a constant has no static labels', () => {
            expect(
                givenProviderTest('$i = START; while ($i < 2) { yield "case $i" => [$i]; $i++; }'),
            ).toEqual(expect.objectContaining({ annotations: { dataProvider: ['provider'] } }));
        });

        it('resolves a foreach over a parenthesized array', () => {
            expect(givenProviderTest("foreach ((['x', 'y']) as $v) { yield $v => [$v]; }")).toEqual(
                expect.objectContaining({
                    annotations: {
                        dataProvider: ['provider'],
                        dataset: ['data set "x"', 'data set "y"'],
                    },
                }),
            );
        });

        it('reads a class constant in a nested provider loop', () => {
            const file = phpUnitProject('tests/NestedLoopProviderTest.php');
            const content = `<?php
namespace Tests;

use PHPUnit\\Framework\\TestCase;

class NestedLoopProviderTest extends TestCase
{
    const CASES = ['alpha', 'beta'];

    /**
     * @dataProvider provider
     */
    public function test_loop(int $a): void
    {
        $this->assertSame($a, $a);
    }

    public static function provider(): iterable
    {
        foreach ([1, 2] as $i) {
            foreach (self::CASES as $case) {
                yield $case . $i => [$i];
            }
        }
    }
}`;

            expect(givenTest(file, content, 'test_loop')).toEqual(
                expect.objectContaining({
                    annotations: {
                        dataProvider: ['provider'],
                        dataset: [
                            'data set "alpha1"',
                            'data set "beta1"',
                            'data set "alpha2"',
                            'data set "beta2"',
                        ],
                    },
                }),
            );
        });

        it('uses an element of the looped array row as the data set key', () => {
            expect(
                givenProviderTest(
                    "foreach ([['a', 1], ['b', 2]] as $row) { yield $row[0] => [$row[1]]; }",
                ),
            ).toEqual(
                expect.objectContaining({
                    annotations: {
                        dataProvider: ['provider'],
                        dataset: ['data set "a"', 'data set "b"'],
                    },
                }),
            );
        });

        it('does not read its own constant for another class constant', () => {
            const file = phpUnitProject('tests/OtherClassConstantProviderTest.php');
            const content = `<?php
namespace Tests;

use PHPUnit\\Framework\\TestCase;

class OtherClassConstantProviderTest extends TestCase
{
    const CASES = ['own'];

    /**
     * @dataProvider provider
     */
    public function test_loop(string $a): void
    {
        $this->assertSame($a, $a);
    }

    public static function provider(): iterable
    {
        foreach (Other::CASES as $case) {
            yield $case => [$case];
        }
    }
}`;

            expect(givenTest(file, content, 'test_loop')).toEqual(
                expect.objectContaining({ annotations: { dataProvider: ['provider'] } }),
            );
        });

        it('reads its own constant through its class name', () => {
            const file = phpUnitProject('tests/OwnClassConstantProviderTest.php');
            const content = `<?php
namespace Tests;

use PHPUnit\\Framework\\TestCase;

class OwnClassConstantProviderTest extends TestCase
{
    const CASES = ['own'];

    /**
     * @dataProvider provider
     */
    public function test_loop(string $a): void
    {
        $this->assertSame($a, $a);
    }

    public static function provider(): iterable
    {
        foreach (OwnClassConstantProviderTest::CASES as $case) {
            yield $case => [$case];
        }
    }
}`;

            expect(givenTest(file, content, 'test_loop')).toEqual(
                expect.objectContaining({
                    annotations: { dataProvider: ['provider'], dataset: ['data set "own"'] },
                }),
            );
        });

        it('labels the data set when its own constant copies a same-named constant of another class (#562)', () => {
            const file = phpUnitProject('tests/Unit/SelfReferenceTest.php');
            const content = `<?php
namespace Tests\\Unit;

use PHPUnit\\Framework\\Attributes\\DataProvider;
use PHPUnit\\Framework\\TestCase;
use Tests\\Support\\Values;

class SelfReferenceTest extends TestCase
{
    private const NAME = Values::NAME;

    public static function nameProvider(): array
    {
        return ['the name' => [self::NAME]];
    }

    #[DataProvider('nameProvider')]
    public function testName(string $name): void
    {
        $this->assertSame('abc', $name);
    }
}`;

            expect(givenTest(file, content, 'testName')).toEqual(
                expect.objectContaining({
                    annotations: {
                        dataProvider: ['nameProvider'],
                        dataset: ['data set "the name"'],
                    },
                }),
            );
        });

        it('reads its own scalar constant in a data set key', () => {
            const file = phpUnitProject('tests/KeysTest.php');
            const content = `<?php

use PHPUnit\\Framework\\Attributes\\DataProvider;
use PHPUnit\\Framework\\TestCase;

class KeysTest extends TestCase
{
    const PREFIX = 'pre ';

    public static function constantProvider(): array
    {
        return [self::PREFIX . 'a' => [1], self::PREFIX . 'b' => [2]];
    }

    #[DataProvider('constantProvider')]
    public function test_constant(int $value): void
    {
        $this->assertTrue($value > 0);
    }
}`;

            expect(givenTest(file, content, 'test_constant')).toEqual(
                expect.objectContaining({
                    annotations: {
                        dataProvider: ['constantProvider'],
                        dataset: ['data set "pre a"', 'data set "pre b"'],
                    },
                }),
            );
        });

        it('decodes escape sequences in a double-quoted data set key', () => {
            expect(givenProviderTest('return ["first\\nsecond" => [1]];')).toEqual(
                expect.objectContaining({
                    annotations: {
                        dataProvider: ['provider'],
                        dataset: ['data set "first\nsecond"'],
                    },
                }),
            );
        });

        it('decodes escape sequences in a data set key that interpolates a variable', () => {
            expect(
                givenProviderTest(
                    'foreach ([\'x\'] as $name) { yield "tab\\t$name" => [1]; yield "quote\\"$name" => [1]; yield "dollar\\$$name" => [1]; }',
                ),
            ).toEqual(
                expect.objectContaining({
                    annotations: {
                        dataProvider: ['provider'],
                        dataset: ['data set "tab\tx"', 'data set "quote"x"', 'data set "dollar$x"'],
                    },
                }),
            );
        });

        it('loop yielding integer keys is renumbered like PHPUnit', () => {
            expect(givenProviderTest('for ($i = 5; $i < 7; $i++) { yield $i => [$i]; }')).toEqual(
                expect.objectContaining({
                    annotations: {
                        dataProvider: ['provider'],
                        dataset: ['data set #0', 'data set #1'],
                    },
                }),
            );
        });

        it('returned array with explicit integer keys is renumbered like PHPUnit', () => {
            expect(givenProviderTest("return [5 => [1], 'named' => [2], 7 => [3]];")).toEqual(
                expect.objectContaining({
                    annotations: {
                        dataProvider: ['provider'],
                        dataset: ['data set #0', 'data set "named"', 'data set #1'],
                    },
                }),
            );
        });

        it.each([
            ['for (++$i)', 'for ($i = 1; $i <= 2; ++$i) { yield "row $i" => [$i]; }'],
            ['for (--$i)', 'for ($i = 2; $i > 0; --$i) { yield "row $i" => [$i]; }'],
            ['for without braces', 'for ($i = 1; $i <= 2; $i++) yield "row $i" => [$i];'],
            ['for with endfor', 'for ($i = 1; $i <= 2; $i++): yield "row $i" => [$i]; endfor;'],
            ['foreach without braces', 'foreach ([1, 2] as $i) yield "row $i" => [$i];'],
            [
                'foreach with endforeach',
                'foreach ([1, 2] as $i): yield "row $i" => [$i]; endforeach;',
            ],
            [
                'while with endwhile',
                '$i = 1; while ($i <= 2): yield "row $i" => [$i]; $i++; endwhile;',
            ],
            [
                'if and else',
                'for ($i = 1; $i <= 2; $i++) { if ($i === 1) { yield "row 1" => [$i]; } else { yield "row 2" => [$i]; } }',
            ],
            [
                'if and elseif',
                'for ($i = 1; $i <= 3; $i++) { if ($i === 1) { yield "row 1" => [$i]; } elseif ($i === 2) { yield "row 2" => [$i]; } }',
            ],
            [
                'if, elseif and else',
                'for ($i = 1; $i <= 2; $i++) { if ($i === 5) { yield "row 5" => [$i]; } elseif ($i === 1) { yield "row 1" => [$i]; } else { yield "row 2" => [$i]; } }',
            ],
            [
                'if and else if',
                'for ($i = 1; $i <= 3; $i++) { if ($i === 1) { yield "row 1" => [$i]; } else if ($i === 2) { yield "row 2" => [$i]; } }',
            ],
            [
                'if and elseif with endif',
                'for ($i = 1; $i <= 3; $i++) { if ($i === 1): yield "row 1" => [$i]; elseif ($i === 2): yield "row 2" => [$i]; endif; }',
            ],
            [
                'if and else without braces',
                'for ($i = 1; $i <= 2; $i++) { if ($i === 1) yield "row 1" => [$i]; else yield "row 2" => [$i]; }',
            ],
            [
                'if and else with endif',
                'for ($i = 1; $i <= 2; $i++) { if ($i === 1): yield "row 1" => [$i]; else: yield "row 2" => [$i]; endif; }',
            ],
        ])('reads the rows of a loop written as %s', (_title, body) => {
            const dataset = givenProviderTest(body)?.annotations?.dataset ?? [];

            expect([...dataset].sort()).toEqual(['data set "row 1"', 'data set "row 2"']);
        });

        it.each([
            [
                'two loops',
                'foreach ([1, 2] as $i) { yield "a$i" => [$i]; } foreach ([1, 2] as $i) { yield "b$i" => [$i]; }',
                ['data set "a1"', 'data set "a2"', 'data set "b1"', 'data set "b2"'],
            ],
            [
                'a yield before a loop',
                'yield "first" => [0]; foreach ([1, 2] as $i) { yield "row $i" => [$i]; }',
                ['data set "first"', 'data set "row 1"', 'data set "row 2"'],
            ],
            [
                'unnamed yields around a loop',
                'yield [0]; foreach ([1, 2] as $i) { yield [$i]; } yield [3];',
                ['data set #0', 'data set #1', 'data set #2', 'data set #3'],
            ],
            [
                'a variable changed by both loops',
                '$n = 0; foreach ([1, 2] as $i) { $n++; yield "row $n" => [$i]; } for ($i = 0; $i < 2; $i++) { $n++; yield "row $n" => [$i]; }',
                ['data set "row 1"', 'data set "row 2"', 'data set "row 3"', 'data set "row 4"'],
            ],
            [
                'a while loop inside a loop',
                'foreach (["a", "b"] as $v) { $i = 0; while ($i < 2) { yield "$v$i" => [$i]; $i++; } }',
                ['data set "a0"', 'data set "a1"', 'data set "b0"', 'data set "b1"'],
            ],
            [
                'yield from an array',
                'yield from ["p" => [1], "q" => [2]];',
                ['data set "p"', 'data set "q"'],
            ],
            [
                'yield from in a loop',
                'foreach ([1, 2] as $i) { yield from ["row $i" => [$i]]; }',
                ['data set "row 1"', 'data set "row 2"'],
            ],
            [
                'yield from beside a yield',
                'yield [0]; yield from [[1], "named" => [2]]; yield [3];',
                ['data set #0', 'data set #1', 'data set "named"', 'data set #2'],
            ],
            [
                'a yield inside an if',
                'if (true) { yield "in if" => [1]; } else { yield "in else" => [1]; }',
                ['data set "in if"'],
            ],
        ])('lists the rows of %s like PHPUnit', (_title, body, dataset) => {
            expect(givenProviderTest(body)?.annotations).toEqual({
                dataProvider: ['provider'],
                dataset,
            });
        });

        it.each([
            [
                'rtrim with characters',
                'foreach (["a/", "b/"] as $s) { yield rtrim($s, "/") => [$s]; }',
                ['data set "a"', 'data set "b"'],
            ],
            ['ltrim with characters', 'yield ltrim("0070", "0") . "x" => [1];', ['data set "70x"']],
            [
                'trim with a range of characters',
                'yield trim("abc1cba", "a..c") . "x" => [1];',
                ['data set "1x"'],
            ],
            [
                'trim with characters special in a pattern',
                'yield trim("]a-^", "]^-") => [1];',
                ['data set "a"'],
            ],
            [
                'trim of a vertical tab only by default',
                'yield trim("\\u{a0}a\\x0b") => [1];',
                ['data set "\u00a0a"'],
            ],
            [
                'concatenation assignment',
                'foreach ([1, 2] as $i) { $key = "k"; $key .= $i; yield $key => [$i]; }',
                ['data set "k1"', 'data set "k2"'],
            ],
            [
                'an array element inside a string',
                'foreach ([["id" => 1], ["id" => 2]] as $r) { yield "row {$r["id"]}" => [$r]; }',
                ['data set "row 1"', 'data set "row 2"'],
            ],
            [
                'a descending range with a step',
                'foreach (range(5, 1, 2) as $i) { yield "r$i" => [$i]; }',
                ['data set "r5"', 'data set "r3"', 'data set "r1"'],
            ],
            [
                'sprintf with a percent sign',
                'yield sprintf("%d%% of %s", 50, "x") => [1];',
                ['data set "50% of x"'],
            ],
            [
                'sprintf with a precision',
                'yield sprintf("%.1f|%f|%05.2f|%05d", 1.5, 2, 3.14159, -3) => [1];',
                ['data set "1.5|2.000000|03.14|-0003"'],
            ],
            [
                'sprintf with alignment and sign',
                'yield sprintf("%-4s|%+d|%4d|%.2s", "ab", 5, 7, "xyz") => [1];',
                ['data set "ab  |+5|   7|xy"'],
            ],
        ])('names the rows with %s like PHPUnit', (_title, body, dataset) => {
            expect(givenProviderTest(body)?.annotations).toEqual({
                dataProvider: ['provider'],
                dataset,
            });
        });

        it.each([
            ['trimmed by a constant', 'rtrim($s, DIRECTORY_SEPARATOR)'],
            ['formatted from an unknown value', 'sprintf("%s", strrev($s))'],
            ['formatted with an unknown specifier', 'sprintf("%b", 3)'],
            ['with a property inside a string', '"row {$s->name}"'],
        ])('rows of a loop %s have no static labels', (_title, key) => {
            expect(givenProviderTest(`foreach (['a'] as $s) { yield ${key} => [$s]; }`)).toEqual(
                expect.objectContaining({ annotations: { dataProvider: ['provider'] } }),
            );
        });

        it.each([
            [
                'string keys',
                'return [...["k" => [1], "j" => [2]], "z" => [3]];',
                ['data set "k"', 'data set "j"', 'data set "z"'],
            ],
            [
                'integer keys',
                'return [[0], ...[5 => [1], 6 => [2]], [9]];',
                ['data set #0', 'data set #1', 'data set #2', 'data set #3'],
            ],
            [
                'the same key twice',
                'return [...["a" => [1]], ...["a" => [2], "b" => [3]]];',
                ['data set "a"', 'data set "b"'],
            ],
        ])('names the rows of an unpacked array with %s like PHPUnit', (_title, body, dataset) => {
            expect(givenProviderTest(body)?.annotations).toEqual({
                dataProvider: ['provider'],
                dataset,
            });
        });

        it('an unpacked method call has no static labels', () => {
            expect(givenProviderTest('return [...self::rows(), "q" => [1]];')?.annotations).toEqual(
                {
                    dataProvider: ['provider'],
                },
            );
        });

        it('a method named like a PHP function has no static labels', () => {
            expect(givenProviderTest('return (new Rows())->range(1, 3);')).toEqual(
                expect.objectContaining({ annotations: { dataProvider: ['provider'] } }),
            );
        });

        it('loop yield with an unresolvable key has no static labels', () => {
            expect(
                givenProviderTest('for ($i = 0; $i < 2; $i++) { yield PHP_VERSION => [$i]; }'),
            ).toEqual(expect.objectContaining({ annotations: { dataProvider: ['provider'] } }));
        });
    });
});
