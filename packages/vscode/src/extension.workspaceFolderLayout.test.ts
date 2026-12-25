import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initTreeSitter } from '@vscode-phpunit/phpunit';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { type ExtensionContext, Uri, type WorkspaceFolder, workspace } from 'vscode';
import { createExtensionContext } from '../fakes/extensionContext';
import { openWorkspace } from '../fakes/openWorkspace';
import { changeWorkspaceFolders } from '../fakes/vscodeEvents';
import { activateExtension } from '../test-support/harness';
import { stubs } from '../test-support/support';
import { collectIds, findItem } from '../test-support/testItems';

const WAIT = { timeout: 10_000 };

let context: ExtensionContext;

beforeAll(async () => initTreeSitter());

beforeEach(() => {
    context = createExtensionContext();
});

const folderId = (folder: WorkspaceFolder) => `folder:${folder.uri.toString()}`;

describe('workspace folder layout', {
    skip: stubs.phpUnit.length === 0 || stubs.pest.length === 0,
}, () => {
    const [phpUnitStub] = stubs.phpUnit;
    const [pestStub] = stubs.pest;
    let phpUnitFolder: WorkspaceFolder;
    let pestFolder: WorkspaceFolder;

    const foldersOf = (controller: { items: Parameters<typeof collectIds>[0] }) =>
        collectIds(controller.items).filter((id) => id.startsWith('folder:'));

    beforeEach(async () => {
        [phpUnitFolder, pestFolder] = await openWorkspace(
            {
                root: phpUnitStub.root,
                name: 'phpunit-stub',
                settings: { php: 'php', phpunit: phpUnitStub.binary, args: phpUnitStub.args },
            },
            {
                root: pestStub.root,
                name: 'pest-stub',
                settings: { php: 'php', phpunit: pestStub.binary, args: pestStub.args },
            },
        );
        Object.defineProperty(workspace, 'workspaceFolders', { value: [phpUnitFolder] });
    });
    afterEach(() => vi.clearAllMocks());

    it('lists the tests of a single folder at the root', async () => {
        const { controller } = await activateExtension(context);

        expect(foldersOf(controller)).toEqual([]);
        expect(findItem(controller.items, 'Assertions (Tests\\Assertions)')).toBeDefined();
    });

    it('moves every folder under a folder item when a second folder joins', async () => {
        const { controller } = await activateExtension(context);

        await changeWorkspaceFolders({ added: [pestFolder] });

        await vi.waitFor(() => {
            expect(foldersOf(controller).sort()).toEqual(
                [folderId(phpUnitFolder), folderId(pestFolder)].sort(),
            );
            const phpUnitItem = findItem(controller.items, folderId(phpUnitFolder));
            expect(
                phpUnitItem && findItem(phpUnitItem.children, 'Assertions (Tests\\Assertions)'),
            ).toBeDefined();
            const pestItem = findItem(controller.items, folderId(pestFolder));
            expect(pestItem && findItem(pestItem.children, 'testsuite:Unit')).toBeDefined();
        }, WAIT);
    });

    it('lists the remaining folder at the root when the second folder leaves', async () => {
        const { controller } = await activateExtension(context);
        await changeWorkspaceFolders({ added: [pestFolder] });
        await vi.waitFor(() => expect(foldersOf(controller)).toHaveLength(2), WAIT);

        await changeWorkspaceFolders({ removed: [pestFolder] });

        await vi.waitFor(() => {
            expect(foldersOf(controller)).toEqual([]);
            expect(findItem(controller.items, 'Assertions (Tests\\Assertions)')).toBeDefined();
        }, WAIT);
        expect(findItem(controller.items, 'testsuite:Unit')).toBeUndefined();
    });

    it('adds and removes the folder item of a folder joining and leaving a multi-root workspace', async () => {
        Object.defineProperty(workspace, 'workspaceFolders', {
            value: [phpUnitFolder, pestFolder],
        });
        const emptyFolder: WorkspaceFolder = {
            index: 2,
            name: 'empty',
            uri: Uri.file(mkdtempSync(join(tmpdir(), 'vscode-phpunit-layout-'))),
        };
        const { controller } = await activateExtension(context);
        await vi.waitFor(() => expect(foldersOf(controller)).toHaveLength(2), WAIT);

        await changeWorkspaceFolders({ added: [emptyFolder] });

        await vi.waitFor(() => expect(foldersOf(controller)).toHaveLength(3), WAIT);
        expect(findItem(controller.items, folderId(emptyFolder))).toBeDefined();
        expect(findItem(controller.items, folderId(phpUnitFolder))).toBeDefined();
        expect(findItem(controller.items, folderId(pestFolder))).toBeDefined();

        await changeWorkspaceFolders({ removed: [emptyFolder] });

        await vi.waitFor(() => expect(foldersOf(controller)).toHaveLength(2), WAIT);
        expect(findItem(controller.items, folderId(emptyFolder))).toBeUndefined();
    });
});
