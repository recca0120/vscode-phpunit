import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { URI } from 'vscode-uri';
import { generateXML } from '../../test-support/phpUnitXml';
import type { AstParser } from '../Interpreter/AstParser/AstParser';
import { ComposerAutoload, PHPUnitXML, PhpParserAstParser, TestParser } from '../index';
import { TestIndex } from './TestIndex';

const testsuite = (name: string) =>
    generateXML(
        `<testsuites><testsuite name="${name}"><directory>tests</directory></testsuite></testsuites>`,
    );

const testCase = (className: string, parent = 'PHPUnit\\Framework\\TestCase', method = 'test_a') =>
    `<?php class ${className} extends \\${parent} { public function ${method}() {} }`;

describe('TestIndex listing again', () => {
    let root: string;
    let phpUnitXML: PHPUnitXML;
    let testIndex: TestIndex;
    let analyzed: string[];
    let located: string[];
    let parserIsReady: boolean;

    const uriOf = (file: string) => URI.file(join(root, file));
    const write = (file: string, content: string) => writeFile(join(root, file), content);
    const list = async (...files: string[]) => {
        testIndex.clear();
        analyzed = [];
        await Promise.all(files.map((file) => testIndex.add(uriOf(file))));
    };
    const listed = () =>
        [...testIndex.files()].map(({ testsuite, tests }) => ({ testsuite, tests }));
    const methods = () =>
        listed().flatMap(({ tests }) =>
            tests.flatMap(({ children = [] }) => children.map(({ methodName }) => methodName)),
        );

    beforeEach(async () => {
        root = await mkdtemp(join(tmpdir(), 'phpunit-index-'));
        await mkdir(join(root, 'tests'));
        await write('tests/ATest.php', testCase('ATest'));
        await write('tests/BTest.php', testCase('BTest'));

        analyzed = [];
        located = [];
        parserIsReady = true;
        phpUnitXML = new PHPUnitXML().load(testsuite('first'), join(root, 'phpunit.xml'));
        const php = new PhpParserAstParser();
        const astParser: AstParser = {
            parse: (code, file) => {
                analyzed.push(file);
                return parserIsReady ? php.parse(code, file) : undefined;
            },
        };
        const autoload = new (class extends ComposerAutoload {
            override locate(fqn: string) {
                located.push(fqn);
                return super.locate(fqn);
            }
        })(() => root);
        testIndex = new TestIndex(phpUnitXML, new TestParser(phpUnitXML, astParser), autoload);
    });
    afterEach(() => rm(root, { recursive: true, force: true }));

    it('gives the same tests without analyzing files that did not change', async () => {
        await list('tests/ATest.php', 'tests/BTest.php');
        const before = structuredClone(listed());

        await list('tests/ATest.php', 'tests/BTest.php');

        expect(analyzed).toEqual([]);
        expect(listed()).toEqual(before);
    });

    it('analyzes only the file that changed', async () => {
        await list('tests/ATest.php', 'tests/BTest.php');
        await write('tests/BTest.php', testCase('BTest', undefined, 'test_b'));

        await list('tests/ATest.php', 'tests/BTest.php');

        expect(analyzed).toEqual([uriOf('tests/BTest.php').fsPath]);
        expect(methods()).toEqual(['test_a', 'test_b']);
    });

    it('gives the tests their new testsuite after the configuration changed', async () => {
        await list('tests/ATest.php');
        phpUnitXML.load(testsuite('second'), join(root, 'phpunit.xml'));

        await list('tests/ATest.php');

        expect(listed()).toEqual([
            { testsuite: 'second', tests: [expect.objectContaining({ testsuite: 'second' })] },
        ]);
    });

    it('analyzes a file again that could not be analyzed before', async () => {
        parserIsReady = false;
        await list('tests/ATest.php');
        parserIsReady = true;

        await list('tests/ATest.php');

        expect(methods()).toEqual(['test_a']);
    });

    it('forgets a file that was not listed the last time', async () => {
        await list('tests/ATest.php', 'tests/BTest.php');
        await list('tests/ATest.php');

        await list('tests/ATest.php', 'tests/BTest.php');

        expect(analyzed).toEqual([uriOf('tests/BTest.php').fsPath]);
    });

    it('does not look up every missing parent for a file that is none of them', async () => {
        await write('tests/ATest.php', testCase('ATest', 'Vendor\\FirstCase'));
        await write('tests/BTest.php', testCase('BTest', 'Vendor\\SecondCase'));
        await write('Helper.php', '<?php class Helper {}');
        await list('tests/ATest.php', 'tests/BTest.php');
        located = [];

        await testIndex.add(uriOf('Helper.php'));

        expect(located).toEqual([]);
    });
});
