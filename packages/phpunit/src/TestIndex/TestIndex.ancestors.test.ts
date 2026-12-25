import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it, onTestFinished } from 'vitest';
import { URI } from 'vscode-uri';
import { generateXML } from '../../test-support/phpUnitXml';
import { createDefaultAstParser } from '../Interpreter/AstParser/createDefaultAstParser';
import { initTreeSitter } from '../Interpreter/AstParser/TreeSitter/TreeSitterParser';
import { PHPUnitXML } from '../PHPUnitXML';
import { TestParser } from '../TestParser';
import type { TestDefinition } from '../types';
import { TestIndex } from './TestIndex';

const givenTestIndex = (text: string, configurationFile: string) => {
    const phpUnitXML = new PHPUnitXML().load(generateXML(text), configurationFile);

    return new TestIndex(phpUnitXML, new TestParser(phpUnitXML, createDefaultAstParser()));
};

const idsOf = (tests: TestDefinition[]): string[] =>
    tests.flatMap(({ id, children = [] }) => [id, ...idsOf(children)]);

const idsIn = (testIndex: TestIndex) => [...testIndex.files()].flatMap(({ tests }) => idsOf(tests));

const fooIds = (testIndex: TestIndex) =>
    idsIn(testIndex)
        .filter((id) => id.startsWith('Foo (Tests\\Foo)::'))
        .sort();

describe('ancestors of test classes', () => {
    beforeAll(async () => initTreeSitter());

    describe('ancestors indexed after the class', () => {
        const indexInOrder = async (files: Record<string, string>, order: string[]) => {
            const root = await mkdtemp(join(tmpdir(), 'vscode-phpunit-'));
            onTestFinished(() => rm(root, { recursive: true, force: true }));
            await mkdir(join(root, 'tests'), { recursive: true });
            for (const [file, code] of Object.entries(files)) {
                await writeFile(join(root, 'tests', file), code);
            }
            const testIndex = givenTestIndex(
                `<testsuites>
                    <testsuite name="Unit">
                        <directory suffix="Test.php">tests</directory>
                    </testsuite>
                </testsuites>`,
                join(root, 'phpunit.xml'),
            );
            for (const file of order) {
                await testIndex.add(URI.file(join(root, 'tests', file)));
            }
            return fooIds(testIndex);
        };

        it('includes test methods of a grandparent class indexed last', async () => {
            const ids = await indexInOrder(
                {
                    'FooTest.php': `<?php
namespace Tests;
class FooTest extends Middle
{
    public function test_own() {}
}
`,
                    'Middle.php': `<?php
namespace Tests;
abstract class Middle extends Top
{
    public function test_middle() {}
}
`,
                    'Top.php': `<?php
namespace Tests;
abstract class Top extends \\PHPUnit\\Framework\\TestCase
{
    public function test_top() {}
}
`,
                },
                ['FooTest.php', 'Middle.php', 'Top.php'],
            );

            expect(ids).toEqual([
                'Foo (Tests\\Foo)::Middle',
                'Foo (Tests\\Foo)::Own',
                'Foo (Tests\\Foo)::Top',
            ]);
        });

        it('includes test methods of a nested trait indexed last', async () => {
            const ids = await indexInOrder(
                {
                    'FooTest.php': `<?php
namespace Tests;
class FooTest extends \\PHPUnit\\Framework\\TestCase
{
    use Outer;

    public function test_own() {}
}
`,
                    'Outer.php': `<?php
namespace Tests;
trait Outer
{
    use Inner;

    public function test_outer() {}
}
`,
                    'Inner.php': `<?php
namespace Tests;
trait Inner
{
    public function test_inner() {}
}
`,
                },
                ['FooTest.php', 'Outer.php', 'Inner.php'],
            );

            expect(ids).toEqual([
                'Foo (Tests\\Foo)::Inner',
                'Foo (Tests\\Foo)::Outer',
                'Foo (Tests\\Foo)::Own',
            ]);
        });
    });

    describe('ancestors renamed or removed', () => {
        const writeProject = async (files: Record<string, string>) => {
            const root = await mkdtemp(join(tmpdir(), 'vscode-phpunit-'));
            onTestFinished(() => rm(root, { recursive: true, force: true }));
            await mkdir(join(root, 'tests'), { recursive: true });
            for (const [file, code] of Object.entries(files)) {
                await writeFile(join(root, 'tests', file), code);
            }
            const testIndex = givenTestIndex(
                `<testsuites>
                    <testsuite name="Unit">
                        <directory suffix="Test.php">tests</directory>
                    </testsuite>
                </testsuites>`,
                join(root, 'phpunit.xml'),
            );
            const uriOf = (file: string) => URI.file(join(root, 'tests', file));
            return { root, testIndex, uriOf };
        };

        it('drops the methods of a trait that was renamed', async () => {
            const { root, testIndex, uriOf } = await writeProject({
                'FooTest.php': `<?php
namespace Tests;
class FooTest extends \\PHPUnit\\Framework\\TestCase
{
    use Shared;

    public function test_own() {}
}
`,
                'Shared.php': `<?php
namespace Tests;
trait Shared
{
    public function test_shared() {}
}
`,
            });
            await testIndex.add(uriOf('FooTest.php'));
            await testIndex.add(uriOf('Shared.php'));

            await writeFile(
                join(root, 'tests/Shared.php'),
                `<?php
namespace Tests;
trait Renamed
{
    public function test_shared() {}
}
`,
            );
            await testIndex.update(uriOf('Shared.php'));

            expect(fooIds(testIndex)).toEqual(['Foo (Tests\\Foo)::Own']);
        });

        it('drops the methods of a parent class whose file was deleted', async () => {
            const { root, testIndex, uriOf } = await writeProject({
                'FooTest.php': `<?php
namespace Tests;
class FooTest extends Base
{
    public function test_own() {}
}
`,
                'Base.php': `<?php
namespace Tests;
abstract class Base extends \\PHPUnit\\Framework\\TestCase
{
    public function test_base() {}
}
`,
            });
            await testIndex.add(uriOf('FooTest.php'));
            await testIndex.add(uriOf('Base.php'));

            await rm(join(root, 'tests/Base.php'));
            await testIndex.remove(uriOf('Base.php'));

            expect(fooIds(testIndex)).toEqual(['Foo (Tests\\Foo)::Own']);
        });

        it('drops a class once its parent stops extending TestCase', async () => {
            const { root, testIndex, uriOf } = await writeProject({
                'FooTest.php': `<?php
namespace Tests;
class FooTest extends Base
{
    public function test_own() {}
}
`,
                'Base.php': `<?php
namespace Tests;
abstract class Base extends \\PHPUnit\\Framework\\TestCase
{
    public function test_base() {}
}
`,
            });
            await testIndex.add(uriOf('Base.php'));
            await testIndex.add(uriOf('FooTest.php'));

            await writeFile(
                join(root, 'tests/Base.php'),
                `<?php
namespace Tests;
abstract class Base
{
    public function test_base() {}
}
`,
            );
            await testIndex.update(uriOf('Base.php'));

            expect(fooIds(testIndex)).toEqual([]);
        });
    });

    describe('classes known not to extend TestCase', () => {
        it('ignores classes whose resolved hierarchy does not reach TestCase', async () => {
            const root = await mkdtemp(join(tmpdir(), 'vscode-phpunit-'));
            onTestFinished(() => rm(root, { recursive: true, force: true }));
            await mkdir(join(root, 'tests/Unit'), { recursive: true });
            await writeFile(
                join(root, 'tests/Unit/PlainHelperTest.php'),
                `<?php

namespace Tests\\Unit;

class PlainHelperTest
{
    public function test_helper() {}
}
`,
            );
            await writeFile(
                join(root, 'tests/Unit/PlainBase.php'),
                `<?php

namespace Tests\\Unit;

class PlainBase
{
    public function test_base() {}
}
`,
            );
            await writeFile(
                join(root, 'tests/Unit/ExtendsPlainBaseTest.php'),
                `<?php

namespace Tests\\Unit;

class ExtendsPlainBaseTest extends PlainBase
{
    public function test_own() {}
}
`,
            );
            const testIndex = givenTestIndex(
                `<testsuites>
                    <testsuite name="Unit">
                        <directory suffix="Test.php">tests/Unit</directory>
                    </testsuite>
                </testsuites>`,
                join(root, 'phpunit.xml'),
            );
            await testIndex.add(URI.file(join(root, 'tests/Unit/PlainBase.php')));
            await testIndex.add(URI.file(join(root, 'tests/Unit/PlainHelperTest.php')));
            await testIndex.add(URI.file(join(root, 'tests/Unit/ExtendsPlainBaseTest.php')));
            expect(idsIn(testIndex).filter((id) => id.includes('Plain'))).toEqual([]);
        });
    });
});
