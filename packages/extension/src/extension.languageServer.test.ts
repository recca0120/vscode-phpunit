import { initTreeSitter } from '@vscode-phpunit/phpunit';
import { phpUnitProject } from '@vscode-phpunit/phpunit/testing';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExtensionContext } from 'vscode';
import { LanguageClient, TransportKind } from 'vscode-languageclient/node';
import { createExtensionContext } from '../fakes/extensionContext';
import { openWorkspace } from '../fakes/openWorkspace';
import { activateExtension } from '../test-support/harness';
import { countItems } from '../test-support/testItems';

describe('language server', () => {
    let context: ExtensionContext;

    beforeAll(async () => initTreeSitter());

    beforeEach(async () => {
        context = createExtensionContext();
        await openWorkspace({
            root: phpUnitProject(''),
            settings: { php: 'php', phpunit: 'vendor/bin/phpunit' },
        });
    });

    const client = () => vi.mocked(LanguageClient).mock.instances[0];

    it('starts and stops with the extension', async () => {
        await activateExtension(context);

        expect(LanguageClient).toHaveBeenCalledTimes(1);
        expect(vi.mocked(LanguageClient).mock.calls[0]).toEqual([
            'phpunit',
            'PHPUnit Language Server',
            {
                module: expect.stringMatching(/[/\\]server\.js$/),
                transport: TransportKind.ipc,
            },
            {},
        ]);
        expect(client().start).toHaveBeenCalledTimes(1);
        expect(client().stop).not.toHaveBeenCalled();

        for (const subscription of context.subscriptions) {
            subscription.dispose();
        }

        expect(client().stop).toHaveBeenCalledTimes(1);
    });

    it('lists the tests when the server cannot start', async () => {
        vi.mocked(LanguageClient.prototype.start).mockRejectedValueOnce(new Error('no server'));

        const { controller } = await activateExtension(context);

        expect(countItems(controller.items)).toBeGreaterThan(0);
    });
});
