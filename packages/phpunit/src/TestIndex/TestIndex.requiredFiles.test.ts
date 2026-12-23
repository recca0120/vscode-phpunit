import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { URI } from 'vscode-uri';
import { parsers } from '../../test-support/parsers';
import { generateXML } from '../../test-support/phpUnitXml';
import { initTreeSitter } from '../Interpreter/AstParser/TreeSitter/TreeSitterParser';
import { PHPUnitXML, TestParser } from '../index';
import { TestIndex } from './TestIndex';

const parent = `<?php
abstract class BaseCase extends \\PHPUnit\\Framework\\TestCase
{
    public function test_base() {}
}
`;

describe.each(parsers)('parent class in a required file (%s)', (_name, createParser) => {
    let root: string;

    beforeAll(async () => initTreeSitter());

    beforeEach(async () => {
        root = await realpath(await mkdtemp(join(tmpdir(), 'vscode-phpunit-')));
        await mkdir(join(root, 'tests'));
        await writeFile(join(root, 'BaseCase.php'), parent);
    });
    afterEach(async () => rm(root, { recursive: true, force: true }));

    const inheritedTests = async (requireLine: string) => {
        await writeFile(
            join(root, 'tests/ChildTest.php'),
            `<?php
${requireLine}

class ChildTest extends BaseCase {}
`,
        );
        const phpUnitXML = new PHPUnitXML().load(
            generateXML(`
            <testsuites>
                <testsuite name="default">
                    <directory>tests</directory>
                </testsuite>
            </testsuites>`),
            join(root, 'phpunit.xml'),
        );
        const testIndex = new TestIndex(phpUnitXML, new TestParser(phpUnitXML, createParser()));
        const uri = URI.file(join(root, 'tests/ChildTest.php'));
        await testIndex.add(uri);

        return testIndex.find(uri)?.tests[0].children?.map(({ methodName }) => methodName);
    };

    it.each([
        [`require dirname(__DIR__) . '/BaseCase.php';`],
        [`require_once dirname(dirname(__FILE__)) . '/BaseCase.php';`],
        [`include '../BaseCase.php';`],
    ])('follows %s', async (requireLine) => {
        expect(await inheritedTests(requireLine)).toEqual(['test_base']);
    });

    it.each([
        [`require $folder . '/BaseCase.php';`],
        [`require __LINE__ . '/BaseCase.php';`],
        [`require basename(__DIR__) . '/BaseCase.php';`],
    ])('leaves the parent unread for %s', async (requireLine) => {
        expect(await inheritedTests(requireLine)).toEqual([]);
    });
});
