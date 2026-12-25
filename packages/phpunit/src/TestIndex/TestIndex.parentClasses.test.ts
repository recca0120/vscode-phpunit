import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { URI } from 'vscode-uri';
import { generateXML } from '../../test-support/phpUnitXml';
import { createDefaultAstParser } from '../Interpreter/AstParser/createDefaultAstParser';
import { initTreeSitter } from '../Interpreter/AstParser/TreeSitter/TreeSitterParser';
import { PHPUnitXML } from '../PHPUnitXML';
import { TestParser } from '../TestParser';
import type { TestDefinition } from '../types';
import { TestIndex } from './TestIndex';

const baseCase = (method: string) => `<?php
namespace Support;
abstract class BaseCase extends RootCase
{
    public function ${method}(): void {}
}
`;

const rootCase = `<?php
namespace Support;
abstract class RootCase extends \\PHPUnit\\Framework\\TestCase
{
    public function test_root(): void {}
}
`;

const childTest = (requires = '') => `<?php
${requires}
class ChildTest extends \\Support\\BaseCase
{
    public function test_child(): void {}
}
`;

describe('parent classes outside the testsuites', () => {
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

    const givenTestIndex = (
        testsuites = `
            <testsuites>
                <testsuite name="default">
                    <directory suffix=".php">tests</directory>
                </testsuite>
            </testsuites>`,
    ) => {
        const phpUnitXML = new PHPUnitXML().load(
            generateXML(testsuites),
            join(root, 'phpunit.xml'),
        );

        return new TestIndex(phpUnitXML, new TestParser(phpUnitXML, createDefaultAstParser()));
    };

    const methodNames = (tests: TestDefinition[]): string[] =>
        tests.flatMap(({ children = [], methodName }) =>
            children.length > 0 ? methodNames(children) : [methodName ?? ''],
        );

    const idsIn = (testIndex: TestIndex) => {
        const idsOf = (tests: TestDefinition[]): string[] =>
            tests.flatMap(({ id, children = [] }) => [id, ...idsOf(children)]);

        return [...testIndex.files()].flatMap(({ tests }) => idsOf(tests));
    };

    const methodsOf = (testIndex: TestIndex, file: string) =>
        methodNames(testIndex.find(uriOf(file))?.tests ?? []).sort();

    it('inherits tests from parents that Composer autoloads', async () => {
        await writeFiles({
            'composer.json': JSON.stringify({
                autoload: { 'psr-4': { 'Support\\': ['missing/', 'support/'] } },
            }),
            'support/BaseCase.php': baseCase('test_base'),
            'support/RootCase.php': rootCase,
            'tests/ChildTest.php': childTest(),
        });
        const testIndex = givenTestIndex();

        await testIndex.update(uriOf('tests/ChildTest.php'));

        expect(methodsOf(testIndex, 'tests/ChildTest.php')).toEqual([
            'test_base',
            'test_child',
            'test_root',
        ]);
    });

    it('inherits tests from parents in required files and skips a missing file', async () => {
        await writeFiles({
            'support/BaseCase.php': baseCase('test_base'),
            'support/RootCase.php': rootCase,
            'tests/ChildTest.php': childTest(`
require_once __DIR__.'/../support/Missing.php';
require_once __DIR__.'/../support/RootCase.php';
require_once __DIR__.'/../support/BaseCase.php';`),
        });
        const testIndex = givenTestIndex();

        await testIndex.update(uriOf('tests/ChildTest.php'));

        expect(methodsOf(testIndex, 'tests/ChildTest.php')).toEqual([
            'test_base',
            'test_child',
            'test_root',
        ]);
    });

    it('updates the inherited tests when the parent changes', async () => {
        await writeFiles({
            'composer.json': JSON.stringify({
                autoload: { 'psr-4': { 'Support\\': 'support/' } },
            }),
            'support/BaseCase.php': baseCase('test_base'),
            'support/RootCase.php': rootCase,
            'tests/ChildTest.php': childTest(),
        });
        const testIndex = givenTestIndex();
        await testIndex.update(uriOf('tests/ChildTest.php'));

        await writeFiles({ 'support/BaseCase.php': baseCase('test_renamed') });
        const { parsed } = await testIndex.update(uriOf('support/BaseCase.php'));

        expect(parsed.map(({ uri }) => uri.fsPath)).toEqual([uriOf('tests/ChildTest.php').fsPath]);
        expect(methodsOf(testIndex, 'tests/ChildTest.php')).toEqual([
            'test_child',
            'test_renamed',
            'test_root',
        ]);
    });

    it('inherits the tests again when a deleted parent comes back', async () => {
        await writeFiles({
            'composer.json': JSON.stringify({
                autoload: { 'psr-4': { 'Support\\': 'support/' } },
            }),
            'support/BaseCase.php': baseCase('test_base'),
            'support/RootCase.php': rootCase,
            'tests/ChildTest.php': childTest(),
        });
        const testIndex = givenTestIndex();
        await testIndex.update(uriOf('tests/ChildTest.php'));

        await rm(join(root, 'support/BaseCase.php'));
        await testIndex.remove(uriOf('support/BaseCase.php'));
        expect(methodsOf(testIndex, 'tests/ChildTest.php')).toEqual(['test_child']);

        await writeFiles({ 'support/BaseCase.php': baseCase('test_again') });
        await testIndex.update(uriOf('support/BaseCase.php'));
        expect(methodsOf(testIndex, 'tests/ChildTest.php')).toEqual([
            'test_again',
            'test_child',
            'test_root',
        ]);
    });

    it('updates only the tests in a testsuite when the parent of a parent changes', async () => {
        await writeFiles({
            'composer.json': JSON.stringify({
                autoload: { 'psr-4': { 'Support\\': 'support/' } },
            }),
            'support/BaseCase.php': baseCase('test_base'),
            'support/RootCase.php': rootCase,
            'tests/ChildTest.php': childTest(),
        });
        const testIndex = givenTestIndex();
        await testIndex.update(uriOf('tests/ChildTest.php'));

        await writeFiles({
            'support/RootCase.php': rootCase.replace('test_root', 'test_renamed'),
        });
        const { parsed } = await testIndex.update(uriOf('support/RootCase.php'));

        expect(parsed.map(({ uri }) => uri.fsPath)).toEqual([uriOf('tests/ChildTest.php').fsPath]);
        expect(methodsOf(testIndex, 'tests/ChildTest.php')).toEqual([
            'test_base',
            'test_child',
            'test_renamed',
        ]);
    });

    describe('a parent copied to another file', () => {
        const copied = 'tests/BaseCaseCopy.php';

        const givenCopiedParent = async () => {
            await writeFiles({
                'support/RootCase.php': rootCase,
                'composer.json': JSON.stringify({
                    autoload: { 'psr-4': { 'Support\\': 'support/' } },
                }),
                'tests/BaseCase.php': baseCase('test_base'),
                'tests/ChildTest.php': childTest(),
                [copied]: baseCase('test_copied'),
            });
            const testIndex = givenTestIndex();
            await testIndex.update(uriOf('tests/BaseCase.php'));
            await testIndex.update(uriOf('tests/ChildTest.php'));
            await testIndex.update(uriOf(copied));

            return testIndex;
        };

        it('keeps the inherited tests when the class in the copy is renamed', async () => {
            const testIndex = await givenCopiedParent();

            await writeFiles({
                [copied]: baseCase('test_copied').replace('BaseCase', 'BaseCaseCopy'),
            });
            await testIndex.update(uriOf(copied));

            expect(methodsOf(testIndex, 'tests/ChildTest.php')).toEqual([
                'test_base',
                'test_child',
                'test_root',
            ]);
        });

        it('keeps the inherited tests when the copy is deleted', async () => {
            const testIndex = await givenCopiedParent();

            await testIndex.remove(uriOf(copied));

            expect(methodsOf(testIndex, 'tests/ChildTest.php')).toEqual([
                'test_base',
                'test_child',
                'test_root',
            ]);
        });

        it('forgets the inherited tests when the original is deleted before the copy', async () => {
            const testIndex = await givenCopiedParent();

            await testIndex.remove(uriOf('tests/BaseCase.php'));
            await testIndex.remove(uriOf(copied));

            expect(methodsOf(testIndex, 'tests/ChildTest.php')).toEqual(['test_child']);
        });
    });

    it('lists a test file that was only read as a parent when its own parent changes', async () => {
        await writeFiles({
            'composer.json': JSON.stringify({
                autoload: { 'psr-4': { 'Support\\': ['support/', 'tests/'] } },
            }),
            'support/RootCase.php': rootCase,
            'tests/BaseCase.php': baseCase('test_base').replace('abstract ', ''),
            'tests/ChildTest.php': childTest(),
        });
        const testIndex = givenTestIndex();
        await testIndex.update(uriOf('tests/ChildTest.php'));
        expect(testIndex.has(uriOf('tests/BaseCase.php'))).toBe(false);

        await testIndex.update(uriOf('support/RootCase.php'));

        expect(methodsOf(testIndex, 'tests/BaseCase.php')).toEqual(['test_base', 'test_root']);
    });

    describe('a testsuite with a suffix', () => {
        const writeProject = async (baseMethods: string[]) => {
            await mkdir(join(root, 'tests/Support'), { recursive: true });
            await mkdir(join(root, 'tests/Unit'), { recursive: true });
            await writeFile(
                join(root, 'composer.json'),
                JSON.stringify({ 'autoload-dev': { 'psr-4': { 'Tests\\': 'tests/' } } }),
            );
            const writeBase = (methods: string[]) =>
                writeFile(
                    join(root, 'tests/Support/BaseCase.php'),
                    `<?php

namespace Tests\\Support;

use PHPUnit\\Framework\\TestCase;

abstract class BaseCase extends TestCase
{
${methods.map((name) => `    public function ${name}() {}`).join('\n')}
}
`,
                );
            await writeBase(baseMethods);
            await writeFile(
                join(root, 'tests/Unit/ChildTest.php'),
                `<?php

namespace Tests\\Unit;

use Tests\\Support\\BaseCase;

class ChildTest extends BaseCase
{
}
`,
            );
            return { writeBase };
        };

        it('updates the subclass tests when the parent class changes', async () => {
            const { writeBase } = await writeProject(['test_a']);
            const testIndex = givenTestIndex(
                `<testsuites>
                    <testsuite name="Unit">
                        <directory suffix="Test.php">tests/Unit</directory>
                    </testsuite>
                </testsuites>`,
            );
            await testIndex.add(URI.file(join(root, 'tests/Unit/ChildTest.php')));

            await writeBase(['test_a', 'test_b']);
            await testIndex.update(URI.file(join(root, 'tests/Support/BaseCase.php')));
            expect(
                idsIn(testIndex)
                    .filter((id) => id.startsWith('Child (Tests\\Unit\\Child)::'))
                    .sort(),
            ).toEqual(['Child (Tests\\Unit\\Child)::A', 'Child (Tests\\Unit\\Child)::B']);
        });
    });
});
