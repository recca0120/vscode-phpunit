import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { initTreeSitter } from '@vscode-phpunit/phpunit';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    type CancellationToken,
    type DocumentLink,
    type DocumentLinkProvider,
    type ExtensionContext,
    languages,
} from 'vscode';
import { createExtensionContext } from '../fakes/extensionContext';
import { openWorkspace } from '../fakes/openWorkspace';
import { createTextDocument } from '../fakes/textDocument';
import { activateExtension } from '../test-support/harness';

describe('links in the test output', () => {
    let tmp: string;
    let context: ExtensionContext;

    beforeAll(async () => initTreeSitter());

    beforeEach(async () => {
        tmp = await realpath(await mkdtemp(join(tmp0(), 'vscode-phpunit-')));
        context = createExtensionContext();
        await mkdir(join(tmp, 'tests'), { recursive: true });
        await writeFile(join(tmp, 'phpunit.xml'), '<phpunit></phpunit>');
        await writeFile(join(tmp, 'tests', 'ATest.php'), '<?php');
        await openWorkspace({ root: tmp, settings: { php: 'php' } });
    });
    afterEach(async () => {
        vi.restoreAllMocks();
        vi.clearAllMocks();
        await rm(tmp, { recursive: true, force: true });
    });

    const tmp0 = () => tmpdir();

    it('points a relative path in the output at the file of the workspace folder', async () => {
        const register = vi.spyOn(languages, 'registerDocumentLinkProvider');
        await activateExtension(context);
        const provider = register.mock.calls[0][1] as DocumentLinkProvider;

        const links = provider.provideDocumentLinks(
            createTextDocument('at tests/ATest.php:3'),
            {} as CancellationToken,
        ) as DocumentLink[];

        expect(
            links.map((link) => [relative(tmp, link.target?.fsPath ?? ''), link.target?.fragment]),
        ).toEqual([[join('tests', 'ATest.php'), 'L3']]);
    });
});
