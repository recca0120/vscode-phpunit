import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initTreeSitter } from '@vscode-phpunit/phpunit';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { type ExtensionContext, Uri } from 'vscode';
import { createExtensionContext } from '../fakes/extensionContext';
import { openWorkspace } from '../fakes/openWorkspace';
import { activateExtension } from '../test-support/harness';

describe('running a test item that belongs to no workspace folder', () => {
    let tmp: string;
    let context: ExtensionContext;

    beforeAll(async () => initTreeSitter());

    beforeEach(async () => {
        tmp = await realpath(await mkdtemp(join(tmpdir(), 'vscode-phpunit-')));
        context = createExtensionContext();
        const roots = [join(tmp, 'a'), join(tmp, 'b')];
        for (const root of roots) {
            await mkdir(root, { recursive: true });
            await writeFile(join(root, 'phpunit.xml'), '<phpunit></phpunit>');
        }
        await openWorkspace(
            { root: roots[0], name: 'a', settings: { php: 'php' } },
            { root: roots[1], name: 'b', settings: { php: 'php' } },
        );
    });
    afterEach(async () => {
        vi.clearAllMocks();
        await rm(tmp, { recursive: true, force: true });
    });

    it('starts a run in every folder for an item without a uri', async () => {
        const extension = await activateExtension(context);
        const orphan = extension.controller.createTestItem('orphan', 'orphan');

        await extension.run([orphan]);

        expect(extension.testRuns()).toHaveLength(2);
    });

    it('starts a run in every folder for an item outside every folder', async () => {
        const extension = await activateExtension(context);
        const outside = extension.controller.createTestItem(
            'outside',
            'outside',
            Uri.file(join(tmp, 'elsewhere', 'XTest.php')),
        );

        await extension.run([outside]);

        expect(extension.testRuns()).toHaveLength(2);
    });
});
