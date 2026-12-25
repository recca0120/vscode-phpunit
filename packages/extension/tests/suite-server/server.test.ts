import * as assert from 'node:assert';
import { activateExtension, type ExtensionApi, waitUntil } from '../helper';

suite('language server', () => {
    let api: ExtensionApi;

    suiteSetup(async () => {
        api = await activateExtension();
    });

    test('answers after the extension started it', async () => {
        await waitUntil(() => api.languageClient.isRunning(), 'the server runs', 20_000);

        assert.strictEqual(api.languageClient.serverName, 'phpunit-language-server');
    });

    test('stops when the extension stops it', async () => {
        await api.languageClient.stop();

        assert.strictEqual(api.languageClient.isRunning(), false);
    });
});
