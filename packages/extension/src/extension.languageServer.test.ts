import { initTreeSitter } from '@vscode-phpunit/phpunit';
import { phpUnitProject } from '@vscode-phpunit/phpunit/testing';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { commands, type ExtensionContext } from 'vscode';
import { LanguageClient, State } from 'vscode-languageclient/node';
import { createExtensionContext } from '../fakes/extensionContext';
import { openWorkspace } from '../fakes/openWorkspace';
import { activateExtension } from '../test-support/harness';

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

    it('keeps its commands when the server cannot start', async () => {
        vi.spyOn(LanguageClient.prototype, 'start').mockRejectedValueOnce(new Error('no server'));

        await activateExtension(context);

        expect(commands.registerCommand).toHaveBeenCalledWith(
            'phpunit.reload',
            expect.any(Function),
        );
    });
});
