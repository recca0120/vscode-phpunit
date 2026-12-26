import { existsSync } from 'node:fs';
import { waitUntil } from '../helper';

suite('installed language pack', () => {
    test('is registered by the first start of VS Code', async () => {
        await waitUntil(
            () => existsSync(process.env.LANGUAGE_PACKS_FILE ?? ''),
            'the language pack is registered',
            20_000,
        );
    });
});
