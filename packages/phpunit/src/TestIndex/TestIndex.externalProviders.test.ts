import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { URI } from 'vscode-uri';
import { parsers } from '../../test-support/parsers';
import { generateXML } from '../../test-support/phpUnitXml';
import { runnerStartedTestIds } from '../../test-support/runner';
import { detectPhpUnitStubs } from '../../test-support/stubs';
import { datasetNaming } from '../Dataset/DatasetNaming';
import { initTreeSitter } from '../Interpreter/AstParser/TreeSitter/TreeSitterParser';
import { PHPUnitXML } from '../PHPUnitXML';
import { TestParser } from '../TestParser';
import type { TestDefinition } from '../types';
import { TestIndex } from './TestIndex';

const composer = JSON.stringify({ autoload: { 'psr-4': { 'Support\\': 'support/' } } });

const rowsClass = (rows: string, declaration = 'class Rows') => `<?php
namespace Support;
${declaration}
{
    public static function rows(): array { return ${rows}; }
}
`;

const testClass = (provider: string, own = '[]') => `<?php
namespace Tests;
use PHPUnit\\Framework\\Attributes\\DataProvider;
use PHPUnit\\Framework\\Attributes\\DataProviderExternal;
use PHPUnit\\Framework\\TestCase;
use Support\\Rows;
class RowsTest extends TestCase
{
    ${provider}
    public function test_rows(int $number): void { $this->assertGreaterThan(0, $number); }
    public static function own(): array { return ${own}; }
}
`;

const external = "#[DataProviderExternal(Rows::class, 'rows')]";

describe.each(parsers)('data providers of another class (%s)', (_name, createParser) => {
    let root: string;

    beforeAll(async () => initTreeSitter());

    beforeEach(async () => {
        root = await realpath(await mkdtemp(join(tmpdir(), 'vscode-phpunit-')));
    });
    afterEach(async () => rm(root, { recursive: true, force: true }));

    const uriOf = (file: string) => URI.file(join(root, file));

    const writeFiles = async (files: Record<string, string>) => {
        for (const [file, content] of Object.entries(files)) {
            await mkdir(dirname(join(root, file)), { recursive: true });
            await writeFile(join(root, file), content);
        }
    };

    const givenTestIndex = async (files: Record<string, string>) => {
        await writeFiles(files);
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
        await testIndex.update(uriOf('tests/RowsTest.php'));

        return testIndex;
    };

    const methodOf = (testIndex: TestIndex): TestDefinition => {
        const find = (tests: TestDefinition[]): TestDefinition | undefined =>
            tests
                .map((test) => (test.methodName === 'test_rows' ? test : find(test.children ?? [])))
                .find((test) => !!test);
        const method = find(testIndex.find(uriOf('tests/RowsTest.php'))?.tests ?? []);

        return method as TestDefinition;
    };
    const datasetsOf = (testIndex: TestIndex) => methodOf(testIndex).annotations?.dataset;

    it('lists the rows in the order of the attributes, with continuing numbers', async () => {
        const testIndex = await givenTestIndex({
            'composer.json': composer,
            'support/Rows.php': rowsClass("['ext' => [1], [2]]"),
            'tests/RowsTest.php': testClass(
                `${external}\n    #[DataProvider('own')]`,
                "['own' => [1], [2]]",
            ),
        });

        expect(datasetsOf(testIndex)).toEqual([
            'data set "ext"',
            'data set #0',
            'data set "own"',
            'data set #1',
        ]);
    });

    it('finds a provider method in the parent and in a trait of the class', async () => {
        const testIndex = await givenTestIndex({
            'composer.json': composer,
            'support/Rows.php':
                '<?php\nnamespace Support;\nclass Rows extends BaseRows { use MoreRows; }\n',
            'support/BaseRows.php': rowsClass("['parent' => [1]]", 'abstract class BaseRows'),
            'support/MoreRows.php': `<?php
namespace Support;
trait MoreRows { public static function more(): array { return ['trait' => [1]]; } }
`,
            'tests/RowsTest.php': testClass(
                `${external}\n    #[DataProviderExternal(Rows::class, 'more')]`,
            ),
        });

        expect(datasetsOf(testIndex)).toEqual(['data set "parent"', 'data set "trait"']);
    });

    it('reads a @dataProvider annotation with a class', async () => {
        const testIndex = await givenTestIndex({
            'composer.json': composer,
            'support/Rows.php': rowsClass("['ext' => [1]]"),
            'tests/RowsTest.php': testClass('/** @dataProvider \\Support\\Rows::rows */'),
        });

        expect(datasetsOf(testIndex)).toEqual(['data set "ext"']);
    });

    it('finds the class in a required file', async () => {
        const testIndex = await givenTestIndex({
            'support/Rows.php': rowsClass("['ext' => [1]]"),
            'tests/RowsTest.php': testClass(external).replace(
                'namespace Tests;',
                "namespace Tests;\nrequire_once __DIR__.'/../support/Rows.php';",
            ),
        });

        expect(datasetsOf(testIndex)).toEqual(['data set "ext"']);
    });

    it('lists no numbers after a provider that cannot be read', async () => {
        const testIndex = await givenTestIndex({
            'composer.json': composer,
            'support/Rows.php': rowsClass('Database::rows()'),
            'tests/RowsTest.php': testClass(
                `${external}\n    #[DataProvider('own')]`,
                "['own' => [1], [2]]",
            ),
        });

        expect(datasetsOf(testIndex)).toEqual(['data set "own"']);
    });

    it('updates the test when the provider is changed, deleted and created', async () => {
        const testIndex = await givenTestIndex({
            'composer.json': composer,
            'support/Rows.php': rowsClass("['old' => [1]]"),
            'tests/RowsTest.php': testClass(external),
        });

        await writeFiles({ 'support/Rows.php': rowsClass("['new' => [1]]") });
        const { parsed } = await testIndex.update(uriOf('support/Rows.php'));
        expect(parsed.map(({ uri }) => uri.fsPath)).toEqual([uriOf('tests/RowsTest.php').fsPath]);
        expect(datasetsOf(testIndex)).toEqual(['data set "new"']);

        await rm(join(root, 'support'), { recursive: true });
        await testIndex.remove(uriOf('support'));
        expect(datasetsOf(testIndex)).toBeUndefined();

        await writeFiles({ 'support/Rows.php': rowsClass("['again' => [1]]") });
        await testIndex.update(uriOf('support/Rows.php'));
        expect(datasetsOf(testIndex)).toEqual(['data set "again"']);
    });

    it('forgets a deleted test that used the provider', async () => {
        const testIndex = await givenTestIndex({
            'composer.json': composer,
            'support/Rows.php': rowsClass("['ext' => [1]]"),
            'tests/RowsTest.php': testClass(external),
        });

        await rm(join(root, 'tests/RowsTest.php'));
        await testIndex.remove(uriOf('tests/RowsTest.php'));

        expect(await testIndex.update(uriOf('support/Rows.php'))).toEqual({
            parsed: [],
            deleted: [],
        });
    });

    it.each(detectPhpUnitStubs().filter(({ name }) => name !== 'v9'))(
        'gives the ids that PHPUnit $phpUnitVersion reports',
        { timeout: 60_000 },
        async ({ root: stubRoot, binary }) => {
            const testIndex = await givenTestIndex({
                'support/Rows.php': rowsClass("['ext' => [1], [2]]"),
                'tests/RowsTest.php': testClass(
                    `#[DataProvider('own')]\n    ${external}`,
                    "[[1], 'own' => [2]]",
                ).replace(
                    'namespace Tests;',
                    "namespace Tests;\nrequire_once __DIR__.'/../support/Rows.php';",
                ),
            });
            const method = methodOf(testIndex);

            expect(
                datasetNaming
                    .fromAnnotations(method, method.annotations?.dataset ?? [])
                    .map(({ id }) => id),
            ).toEqual(
                runnerStartedTestIds(
                    [binary, '--no-configuration', '--teamcity', join(root, 'tests/RowsTest.php')],
                    stubRoot,
                ),
            );
        },
    );
});
