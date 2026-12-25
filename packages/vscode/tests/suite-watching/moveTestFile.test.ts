import * as assert from 'node:assert';
import { rename } from 'node:fs/promises';
import { join } from 'node:path';
import * as vscode from 'vscode';
import { activateExtension, collectTestItemIds, findTestItem, waitUntil } from '../helper';

suite('moving a test file to another directory', () => {
    test('lists its tests at the new file', async () => {
        const ctrl = (await activateExtension()).testController;
        const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? '';
        await ctrl.resolveHandler?.(undefined);
        const ids = () => collectTestItemIds(ctrl.items).sort();
        const fileOfA = () => findTestItem(ctrl.items, 'A')?.uri?.toString();
        await waitUntil(() => ids().length === 4, 'the tests are listed', 15_000);
        await new Promise((resolve) => setTimeout(resolve, 2000));

        const moved = join(root, 'tests/Unit/ATest.php');
        await rename(join(root, 'tests/ATest.php'), moved);
        await new Promise((resolve) => setTimeout(resolve, 5000));

        assert.deepStrictEqual(ids(), ['A', 'A::It works', 'B', 'B::It works']);
        assert.strictEqual(fileOfA(), vscode.Uri.file(moved).toString());
    });
});
