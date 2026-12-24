import { describe, expect, it } from 'vitest';
import { TestOutputParser } from './TestOutputParser';
import { TeamcityEvent } from './types';

const evaluated =
    "php_qn:///app/vendor/pestphp/pest/src/Factories/TestCaseFactory.php(179) : eval()|'d code::";

const line = (event: string, name: string, attributes: Record<string, string> = {}) =>
    `##teamcity[${event} name='${name}'${Object.entries(attributes)
        .map(([key, value]) => ` ${key}='${value}'`)
        .join('')} flowId='41753']`;

const started = (className: string, method: string, event = 'testStarted') =>
    line(event, method, { locationHint: `${evaluated}\\P\\${className}::${method}` });

describe('TestOutputParser with --parallel on Pest v2, v3 and v4', () => {
    const givenParser = (...knownIds: string[]) => TestOutputParser.forTests(knownIds, '/app');

    it.each([
        ['it has two words', '__pest_evaluable_it_has_two_words'],
        ['it-s a_b (x)?', '__pest_evaluable_it_s_a__b__x__'],
        ['`My Thing` → it fails', '__pest_evaluable__My_Thing__→_it_fails'],
        ['it 計算加總', '__pest_evaluable_it_計算加總'],
        ['it calls Foo::bar', '__pest_evaluable_it_calls_Foo__bar'],
    ])('reports "%s" by its own title', (title, method) => {
        const id = `tests/Unit/ExampleTest.php::${title}`;
        const parser = givenParser(id);

        expect(parser.parse(started('Tests\\Unit\\ExampleTest', method))).toMatchObject({
            event: TeamcityEvent.testStarted,
            id,
            name: title,
            file: 'tests/Unit/ExampleTest.php',
        });
        expect(parser.parse(line('testFinished', method, { duration: '9' }))).toMatchObject({
            event: TeamcityEvent.testFinished,
            id,
            name: title,
            duration: 9,
        });
    });

    it('names a test in nested describe blocks the way Pest v2 does without --parallel', () => {
        const parser = givenParser('tests/Unit/ExampleTest.php::`outer` → `in-ner` → it works');

        expect(
            parser.parse(
                started('Tests\\Unit\\ExampleTest', '__pest_evaluable__in_ner__→_it_works'),
            ),
        ).toMatchObject({
            id: 'tests/Unit/ExampleTest.php::`in-ner` → it works',
            name: '`in-ner` → it works',
        });
    });

    it('prefers a test whose whole title matches over one in nested describe blocks', () => {
        const parser = givenParser(
            'tests/Unit/ExampleTest.php::`a-b` → it works',
            'tests/Unit/ExampleTest.php::`outer` → `a b` → it works',
        );

        expect(
            parser.parse(started('Tests\\Unit\\ExampleTest', '__pest_evaluable__a_b__→_it_works')),
        ).toMatchObject({ id: 'tests/Unit/ExampleTest.php::`a-b` → it works' });
    });

    it('reports a failure', () => {
        const id = 'tests/Unit/ExampleTest.php::it fails';
        const parser = givenParser(id);
        const method = '__pest_evaluable_it_fails';
        parser.parse(started('Tests\\Unit\\ExampleTest', method));
        parser.parse(
            line('testFailed', method, {
                message: 'Failed asserting that 1 is identical to 2.',
                details: '/app/tests/Unit/ExampleTest.php:3|n',
                duration: '9',
            }),
        );

        expect(parser.parse(line('testFinished', method, { duration: '9' }))).toMatchObject({
            event: TeamcityEvent.testFailed,
            id,
            name: 'it fails',
            message: 'Failed asserting that 1 is identical to 2.',
            details: [{ file: '/app/tests/Unit/ExampleTest.php', line: 3 }],
        });
    });

    it('keeps the name of a data set, also when only another data set is known', () => {
        const parser = givenParser('tests/Unit/ExampleTest.php::it adds with data set "(1)"');
        const method = '__pest_evaluable_it_adds with data set "(|\'a_b|\')"';

        expect(parser.parse(started('Tests\\Unit\\ExampleTest', method))).toMatchObject({
            id: 'tests/Unit/ExampleTest.php::it adds with data set "(\'a_b\')"',
            name: 'it adds with data set "(\'a_b\')"',
        });
    });

    it('reports the suite of a file by the file', () => {
        const parser = givenParser('tests/Unit/foo-bar.baz.php::it works');
        const className = 'P\\Tests\\Unit\\foobar';

        expect(
            parser.parse(
                line('testSuiteStarted', className, { locationHint: `${evaluated}\\${className}` }),
            ),
        ).toMatchObject({ id: 'tests/Unit/foo-bar.baz.php', file: 'tests/Unit/foo-bar.baz.php' });
    });

    it('tells the same title in two files apart', () => {
        const parser = givenParser(
            'tests/Unit/ExampleTest.php::it works',
            'modules/shop/tests/Unit/ExampleTest.php::it works',
        );
        const method = '__pest_evaluable_it_works';

        expect(
            parser.parse(started('Modules\\shop\\tests\\Unit\\ExampleTest', method)),
        ).toMatchObject({ id: 'modules/shop/tests/Unit/ExampleTest.php::it works' });
        expect(parser.parse(started('Tests\\Unit\\ExampleTest', method))).toMatchObject({
            id: 'tests/Unit/ExampleTest.php::it works',
        });
    });

    it.each([
        ['title', 'Tests\\Unit\\ExampleTest', '__pest_evaluable_it_is_unknown'],
        ['file', 'Tests\\Unit\\OtherTest', '__pest_evaluable_it_works'],
    ])('does not guess a test when its %s is unknown', (_, className, method) => {
        const parser = givenParser('tests/Unit/ExampleTest.php::it works');

        expect(parser.parse(started(className, method))).toMatchObject({ name: method });
        expect(parser.parse(started(className, method))).not.toMatchObject({
            id: 'tests/Unit/ExampleTest.php::it works',
        });
    });
});
