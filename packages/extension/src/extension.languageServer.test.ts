import { initTreeSitter } from '@vscode-phpunit/phpunit';
import { phpUnitProject } from '@vscode-phpunit/phpunit/testing';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExtensionContext } from 'vscode';
import { LanguageClient, State } from 'vscode-languageclient/node';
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
        await vi.waitFor(() => expect(client().isRunning()).toBe(true));

        expect(client().initializeResult?.serverInfo?.name).toBe('phpunit-language-server');

        for (const subscription of context.subscriptions) {
            subscription.dispose();
        }

        await vi.waitFor(() => expect(client().state).toBe(State.Stopped));
    });

    it('lists the tests when the server cannot start', async () => {
        vi.spyOn(LanguageClient.prototype, 'start').mockRejectedValueOnce(new Error('no server'));

        const { controller } = await activateExtension(context);

        expect(countItems(controller.items)).toBeGreaterThan(0);
    });
});
