import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { initTreeSitter, VAR_WORKSPACE_FOLDER } from '@vscode-phpunit/phpunit';
import { afterEach, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { type ExtensionContext, Uri, window } from 'vscode';
import { createExtensionContext } from '../fakes/extensionContext';
import { invalidatedResults } from '../fakes/invalidatedResults';
import { openWorkspace } from '../fakes/openWorkspace';
import { activateExtension } from '../test-support/harness';
import { createTemporaryDirectory, temporaryFiles } from '../test-support/temporaryWorkspace';
import { allIds, filesOf, findItem } from '../test-support/testItems';

const testsuite = (directory: string) => `<?xml version="1.0" encoding="UTF-8"?>
<phpunit>
    <testsuites>
        <testsuite name="default">
            <directory>${directory}</directory>
        </testsuite>
    </testsuites>
</phpunit>
`;

const baseCase = `<?php

namespace Base;

use PHPUnit\\Framework\\TestCase;

abstract class BaseCase extends TestCase
{
    public function test_inherited(): void
    {
        $this->assertTrue(true);
    }
}
`;

const childTest = `<?php

class ChildTest extends Base\\BaseCase
{
    public function test_own(): void
    {
        $this->assertTrue(true);
    }
}
`;

const autoloadDev = `{
    "autoload-dev": {
        "psr-4": {
            "Base\\\\": "lib/"
        }
    }
}
`;

const testCase = (name: string) => `<?php

use PHPUnit\\Framework\\TestCase;

class ${name} extends TestCase
{
    public function test_it_works(): void
    {
        $this->assertTrue(true);
    }
}
`;

describe('phpunit.xml and the files it points to', () => {
    let tmp: string;
    let context: ExtensionContext;
    const { writeFiles, createFile, changeFile, deleteFile } = temporaryFiles(() => tmp);

    beforeAll(async () => initTreeSitter());

    beforeEach(async () => {
        tmp = await createTemporaryDirectory();
        context = createExtensionContext();
    });
    afterEach(async () => {
        vi.clearAllMocks();
        await rm(tmp, { recursive: true, force: true });
    });

    describe('reloading the tests when the configuration file changes', () => {
        it('reloads when phpunit.xml changes', async () => {
            await writeFiles({
                'phpunit.xml': testsuite('a'),
                'a/ATest.php': testCase('ATest'),
                'b/BTest.php': testCase('BTest'),
            });
            await openWorkspace({ root: tmp, settings: { php: 'php' } });
            const extension = await activateExtension(context);
            await extension.resolve();
            const { items } = extension.controller;
            expect(filesOf(items)).toEqual([join(tmp, 'a/ATest.php')]);

            await changeFile('phpunit.xml', testsuite('b'));

            await vi.waitFor(() => expect(filesOf(items)).toEqual([join(tmp, 'b/BTest.php')]));
        });

        it('reloads when the file given with -c changes', async () => {
            await writeFiles({
                'phpunit.custom.xml': testsuite('a'),
                'a/ATest.php': testCase('ATest'),
                'b/BTest.php': testCase('BTest'),
            });
            await openWorkspace({
                root: tmp,
                settings: { php: 'php', args: ['-c', 'phpunit.custom.xml'] },
            });
            const extension = await activateExtension(context);
            await extension.resolve();
            const { items } = extension.controller;
            expect(filesOf(items)).toEqual([join(tmp, 'a/ATest.php')]);

            await changeFile('phpunit.custom.xml', testsuite('b'));

            await vi.waitFor(() => expect(filesOf(items)).toEqual([join(tmp, 'b/BTest.php')]));
        });
    });

    describe('reloading the tests when the configuration file is created, deleted or changed', () => {
        it('reloads when phpunit.xml is created', async () => {
            await writeFiles({
                'a/ATest.php': testCase('ATest'),
                'b/BTest.php': testCase('BTest'),
            });
            await openWorkspace({ root: tmp, settings: { php: 'php' } });
            const extension = await activateExtension(context);
            await extension.resolve();
            const { items } = extension.controller;
            expect(filesOf(items).sort()).toEqual([
                join(tmp, 'a/ATest.php'),
                join(tmp, 'b/BTest.php'),
            ]);

            await createFile('phpunit.xml', testsuite('a'));

            await vi.waitFor(() => expect(filesOf(items)).toEqual([join(tmp, 'a/ATest.php')]));
        });

        it.each([
            ['an absolute path', (root: string) => join(root, 'phpunit.custom.xml')],
            [VAR_WORKSPACE_FOLDER, () => `${VAR_WORKSPACE_FOLDER}/phpunit.custom.xml`],
        ])('reloads when the file given with -c as %s changes', async (_, configurationFile) => {
            await writeFiles({
                'phpunit.custom.xml': testsuite('a'),
                'a/ATest.php': testCase('ATest'),
                'b/BTest.php': testCase('BTest'),
            });
            await openWorkspace({
                root: tmp,
                settings: { php: 'php', args: ['-c', configurationFile(tmp)] },
            });
            const extension = await activateExtension(context);
            await extension.resolve();
            const { items } = extension.controller;
            expect(filesOf(items)).toEqual([join(tmp, 'a/ATest.php')]);

            await changeFile('phpunit.custom.xml', testsuite('b'));

            await vi.waitFor(() => expect(filesOf(items)).toEqual([join(tmp, 'b/BTest.php')]));
        });

        it('reloads when the file given with -c outside the workspace folder changes', async () => {
            await writeFiles({
                'phpunit.xml': testsuite('proj/a'),
                'proj/a/ATest.php': testCase('ATest'),
                'proj/b/BTest.php': testCase('BTest'),
            });
            await openWorkspace({
                root: join(tmp, 'proj'),
                settings: { php: 'php', args: ['-c', '../phpunit.xml'] },
            });
            const extension = await activateExtension(context);
            await extension.resolve();
            const { items } = extension.controller;
            expect(filesOf(items)).toEqual([join(tmp, 'proj/a/ATest.php')]);

            await changeFile('phpunit.xml', testsuite('proj/b'));

            await vi.waitFor(() => expect(filesOf(items)).toEqual([join(tmp, 'proj/b/BTest.php')]));
        });

        it('lists the tests as a start without phpunit.xml does once phpunit.xml is deleted', async () => {
            await writeFiles({
                'phpunit.xml': testsuite('a'),
                'a/ATest.php': testCase('ATest'),
                'b/BTest.php': testCase('BTest'),
            });
            await openWorkspace({ root: tmp, settings: { php: 'php' } });
            const extension = await activateExtension(context);
            await extension.resolve();
            const { items } = extension.controller;
            expect(filesOf(items)).toEqual([join(tmp, 'a/ATest.php')]);

            await deleteFile('phpunit.xml');

            await vi.waitFor(() =>
                expect(filesOf(items).sort()).toEqual([
                    join(tmp, 'a/ATest.php'),
                    join(tmp, 'b/BTest.php'),
                ]),
            );
        });

        it('reloads when composer.json changes', async () => {
            await writeFiles({
                'phpunit.xml': testsuite('tests'),
                'composer.json': '{}\n',
                'lib/BaseCase.php': baseCase,
                'tests/ChildTest.php': childTest,
            });
            await openWorkspace({ root: tmp, settings: { php: 'php' } });
            const extension = await activateExtension(context);
            await extension.resolve();
            const { items } = extension.controller;
            expect(allIds(items)).toEqual(['Child', 'Child::Own']);

            await changeFile('composer.json', autoloadDev);

            await vi.waitFor(() =>
                expect(allIds(items)).toEqual(['Child', 'Child::Own', 'Child::Inherited']),
            );
        });

        it('reloads when composer.lock changes', async () => {
            await writeFiles({
                'phpunit.xml': testsuite('tests'),
                'composer.lock': '{}\n',
                'tests/ATest.php': testCase('ATest'),
            });
            await openWorkspace({ root: tmp, settings: { php: 'php' } });
            const extension = await activateExtension(context);
            await extension.resolve();
            const { controller } = extension;
            invalidatedResults(controller).length = 0;

            await changeFile('composer.lock', '{"packages":[]}\n');

            await vi.waitFor(() =>
                expect([...invalidatedResults(controller)].sort()).toEqual(['A', 'A::It works']),
            );
        });

        it('reloads when composer.json is deleted', async () => {
            await writeFiles({
                'phpunit.xml': testsuite('tests'),
                'composer.json': autoloadDev,
                'lib/BaseCase.php': baseCase,
                'tests/ChildTest.php': childTest,
            });
            await openWorkspace({ root: tmp, settings: { php: 'php' } });
            const extension = await activateExtension(context);
            await extension.resolve();
            const { items } = extension.controller;
            expect(allIds(items)).toEqual(['Child', 'Child::Own', 'Child::Inherited']);

            await deleteFile('composer.json');

            await vi.waitFor(() => expect(allIds(items)).toEqual(['Child', 'Child::Own']));
        });

        it('watches the test files of the new testsuite directory after a reload', async () => {
            await writeFiles({
                'phpunit.xml': testsuite('a'),
                'a/ATest.php': testCase('ATest'),
                'b/BTest.php': testCase('BTest'),
            });
            await openWorkspace({ root: tmp, settings: { php: 'php' } });
            const extension = await activateExtension(context);
            await extension.resolve();
            const { items } = extension.controller;
            await changeFile('phpunit.xml', testsuite('b'));
            await vi.waitFor(() => expect(filesOf(items)).toEqual([join(tmp, 'b/BTest.php')]));

            await createFile('b/CTest.php', testCase('CTest'));

            await vi.waitFor(() =>
                expect(filesOf(items)).toEqual([
                    join(tmp, 'b/BTest.php'),
                    join(tmp, 'b/CTest.php'),
                ]),
            );
        });

        it('reloads once the configuration files stop changing', async () => {
            await writeFiles({
                'phpunit.xml': testsuite('a'),
                'composer.lock': '{}',
                'a/ATest.php': testCase('ATest'),
                'b/BTest.php': testCase('BTest'),
            });
            await openWorkspace({ root: tmp, settings: { php: 'php' } });
            const extension = await activateExtension(context);
            await extension.resolve();
            const { items } = extension.controller;
            vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
            onTestFinished(() => {
                vi.useRealTimers();
            });

            await changeFile('phpunit.xml', testsuite('b'));
            await vi.advanceTimersByTimeAsync(300);
            await changeFile('composer.lock', '{}');
            await vi.advanceTimersByTimeAsync(499);
            expect(filesOf(items)).toEqual([join(tmp, 'a/ATest.php')]);

            await vi.advanceTimersByTimeAsync(1);
            vi.useRealTimers();
            await vi.waitFor(() => expect(filesOf(items)).toEqual([join(tmp, 'b/BTest.php')]));
        });
    });

    describe('a malformed phpunit.xml', () => {
        const malformed = `<?xml version="1.0" encoding="UTF-8"?>
<phpunit>
    <testsuites>
        <testsuite name="default">
            <directory>tests</directory>
        </testsuite>
</phpunit>
`;
        const reason =
            "Expected closing tag 'testsuites' (opened in line 3, col 5) instead of closing tag 'phpunit'.";

        const openTwoFolders = async () => {
            await writeFiles({
                'a/phpunit.xml': malformed,
                'a/tests/ATest.php': testCase('ATest'),
                'b/phpunit.xml': testsuite('tests'),
                'b/tests/BTest.php': testCase('BTest'),
            });
            await openWorkspace(
                { root: join(tmp, 'a'), name: 'a', settings: { php: 'php' } },
                { root: join(tmp, 'b'), name: 'b', settings: { php: 'php' } },
            );
            const extension = await activateExtension(context);
            await extension.resolve();
            const folderOf = (name: string) =>
                findItem(
                    extension.controller.items,
                    `folder:${Uri.file(join(tmp, name)).toString()}`,
                );
            return { extension, folderOf };
        };

        it('shows the XML error on its folder and lists none of its tests', async () => {
            const { extension, folderOf } = await openTwoFolders();

            expect(folderOf('a')?.error).toBe(`${join(tmp, 'a/phpunit.xml')}:7 ${reason}`);
            expect(folderOf('b')?.error).toBeUndefined();
            expect(allIds(extension.controller.items)).toContain('B::It works');
            expect(allIds(extension.controller.items)).not.toContain('A::It works');
        });

        it('clears the error once phpunit.xml is fixed', async () => {
            const { folderOf } = await openTwoFolders();

            await changeFile('a/phpunit.xml', testsuite('tests'));

            await vi.waitFor(() => expect(folderOf('a')?.error).toBeUndefined());
        });

        it('shows the XML error in a message in a single-folder workspace', async () => {
            await writeFiles({
                'phpunit.xml': malformed,
                'tests/ATest.php': testCase('ATest'),
            });
            await openWorkspace({ root: tmp, settings: { php: 'php' } });
            const extension = await activateExtension(context);
            await extension.resolve();

            expect(window.showErrorMessage).toHaveBeenCalledWith(
                `PHPUnit: ${join(tmp, 'phpunit.xml')}:7 ${reason}`,
            );
        });
    });

    describe('a configuration file outside the workspace folder', () => {
        it('lists only the tests inside the folder, not those of a sibling sharing its prefix', async () => {
            await writeFiles({
                'phpunit.xml': testsuite('.'),
                'proj/tests/ATest.php': testCase('ATest'),
                'project2/tests/BTest.php': testCase('BTest'),
            });
            await openWorkspace({
                root: join(tmp, 'proj'),
                settings: { php: 'php', args: ['-c', '../phpunit.xml'] },
            });
            const extension = await activateExtension(context);
            await extension.resolve();

            expect(filesOf(extension.controller.items)).toEqual([
                join(tmp, 'proj/tests/ATest.php'),
            ]);
        });
    });
});
