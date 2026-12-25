import * as assert from 'node:assert';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import * as vscode from 'vscode';
import { activateExtension, collectTestItemIds, waitUntil } from '../helper';

suite('changing files in src that the tests use', () => {
    test('updates the data sets and the inherited tests', async () => {
        const ctrl = (await activateExtension()).testController;
        const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? '';
        await ctrl.resolveHandler?.(undefined);
        const ids = () => collectTestItemIds(ctrl.items).sort();
        await waitUntil(() => ids().length > 0, 'the tests are listed', 15_000);
        assert.deepStrictEqual(ids(), [
            'Child',
            'Child::Base',
            'Child::Rows',
            'Child::Rows with data set "first"',
        ]);
        await new Promise((resolve) => setTimeout(resolve, 2000));

        const replaceIn = async (file: string, from: string, to: string) => {
            const path = join(root, file);
            await writeFile(path, (await readFile(path, 'utf8')).replace(from, to));
        };
        await replaceIn('src/Rows.php', 'first', 'second');
        await replaceIn('src/BaseCase.php', 'test_base', 'test_renamed');

        const expected = [
            'Child',
            'Child::Renamed',
            'Child::Rows',
            'Child::Rows with data set "second"',
        ];
        await waitUntil(
            () => ids().join() === expected.join(),
            'the tests are updated',
            10_000,
        ).catch(() => undefined);
        assert.deepStrictEqual(ids(), expected);
    });
});
