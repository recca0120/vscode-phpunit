import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { initTreeSitter } from '@vscode-phpunit/phpunit';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { type ExtensionContext, window } from 'vscode';
import { createExtensionContext } from '../fakes/extensionContext';
import { openWorkspace } from '../fakes/openWorkspace';
import { changeWorkspaceFolders } from '../fakes/vscodeEvents';
import { activateExtension } from '../test-support/harness';
import { createTemporaryDirectory, temporaryFiles } from '../test-support/temporaryWorkspace';
import { filesOf, findItem } from '../test-support/testItems';

const WAIT = { timeout: 10_000 };

const phpunitXml = `<?xml version="1.0" encoding="UTF-8"?>
<phpunit>
    <testsuites>
        <testsuite name="default">
            <directory>tests</directory>
        </testsuite>
    </testsuites>
</phpunit>
`;

const testCase = (name: string) => `<?php

class ${name} extends PHPUnit\\Framework\\TestCase
{
    public function test_it_works(): void {}
}
`;

describe('workspace folders joining and leaving', () => {
    let tmp: string;
    let context: ExtensionContext;
    const { writeFiles, changeFile } = temporaryFiles(() => tmp);

    beforeAll(async () => initTreeSitter());

    beforeEach(async () => {
        tmp = await createTemporaryDirectory();
        context = createExtensionContext();
    });
    afterEach(async () => {
        vi.clearAllMocks();
        await rm(tmp, { recursive: true, force: true });
    });

    const openFolders = async (...names: string[]) => {
        for (const name of names) {
            await writeFiles({
                [`${name}/phpunit.xml`]: phpunitXml,
                [`${name}/tests/${name.toUpperCase()}Test.php`]: testCase(
                    `${name.toUpperCase()}Test`,
                ),
            });
        }

        return openWorkspace(
            ...names.map((name) => ({ root: join(tmp, name), name, settings: { php: 'php' } })),
        );
    };

    it('shows an XML error in a message once only one folder is left', async () => {
        const [, second] = await openFolders('a', 'b');
        const extension = await activateExtension(context);
        await extension.resolve();
        await changeWorkspaceFolders({ removed: [second] });
        await vi.waitFor(
            () =>
                expect(filesOf(extension.controller.items)).toEqual([
                    join(tmp, 'a/tests/ATest.php'),
                ]),
            WAIT,
        );
        await extension.resolve();

        await changeFile('a/phpunit.xml', phpunitXml.replace('</testsuites>', ''));

        await vi.waitFor(
            () =>
                expect(window.showErrorMessage).toHaveBeenCalledWith(
                    expect.stringContaining(join(tmp, 'a/phpunit.xml')),
                ),
            WAIT,
        );
    });

    it('lists the tests of every folder when several join at once', async () => {
        const folders = await openFolders('a', 'b', 'c', 'd');
        await openWorkspace(
            ...folders.slice(0, 2).map(({ uri, name }) => ({ root: uri.fsPath, name })),
        );
        const { controller } = await activateExtension(context);

        await changeWorkspaceFolders({ added: folders.slice(2) });

        await vi.waitFor(
            () =>
                expect(
                    folders.map(({ uri }) => {
                        const item = findItem(controller.items, `folder:${uri.toString()}`);
                        return item && filesOf(item.children);
                    }),
                ).toEqual(
                    folders.map(({ uri, name }) => [
                        join(uri.fsPath, `tests/${name.toUpperCase()}Test.php`),
                    ]),
                ),
            WAIT,
        );
    });
});
