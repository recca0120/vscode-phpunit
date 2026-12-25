import * as assert from 'node:assert';
import type { ChildProcess } from 'node:child_process';
import { activateExtension, collectTestItemIds, type ExtensionApi, waitUntil } from '../helper';

suite('language server', () => {
    let api: ExtensionApi;

    suiteSetup(async () => {
        api = await activateExtension();
    });

    test('answers after the extension started it', async () => {
        await waitUntil(() => api.languageClient.isRunning(), 'the server runs', 20_000);

        assert.strictEqual(api.languageClient.serverName, 'phpunit-language-server');
    });

    test('lists the tests again after its process died', async () => {
        const { testController: ctrl, languageClient, onDidReload } = api;
        await ctrl.resolveHandler?.(undefined);
        const before = collectTestItemIds(ctrl.items).sort();
        assert.ok(before.length > 0);
        let reloaded = false;
        const listening = onDidReload(() => {
            reloaded = true;
        });

        const { client } = languageClient as unknown as {
            client: { _serverProcess: ChildProcess };
        };
        client._serverProcess.kill('SIGKILL');
        await waitUntil(() => reloaded, 'the tests are reloaded', 20_000);
        listening.dispose();

        assert.deepStrictEqual(collectTestItemIds(ctrl.items).sort(), before);
    });

    test('stops when the extension stops it', async () => {
        await api.languageClient.stop();

        assert.strictEqual(api.languageClient.isRunning(), false);
    });
});
