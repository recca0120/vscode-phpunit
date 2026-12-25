import * as assert from 'node:assert';
import { existsSync, renameSync } from 'node:fs';
import * as vscode from 'vscode';
import { activateExtension, waitForTestItems } from '../helper';

suite('the folder of an open project', () => {
    test('can be renamed', async () => {
        const { testController } = await activateExtension();
        await testController.resolveHandler?.(undefined);
        await waitForTestItems(testController, 2);
        const folder = vscode.workspace.workspaceFolders?.[0].uri.fsPath as string;
        const renamed = `${folder}-renamed`;

        renameSync(folder, renamed);

        assert.ok(existsSync(renamed));
        renameSync(renamed, folder);
    });
});
