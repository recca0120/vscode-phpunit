import * as assert from 'node:assert';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as vscode from 'vscode';
import { activateExtension, recordTestRuns, waitUntil } from '../helper';

suite('running the tests through the language server', () => {
    test('starts the detected Pest binary with the environment of VS Code', async () => {
        const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? '';
        const { testController } = await activateExtension();
        await testController.resolveHandler?.(undefined);
        const recorder = recordTestRuns(testController);

        await vscode.commands.executeCommand('phpunit.run-all');
        await waitUntil(() => recorder.runs[0]?.ended, 'the run ends', 20_000);
        recorder.restore();

        const environment = join(root, 'environment.json');
        assert.ok(existsSync(environment), 'vendor/bin/pest was not started');
        assert.deepStrictEqual(
            JSON.parse(readFileSync(environment, 'utf8')).sort(),
            Object.keys(process.env)
                .filter((name) => name.startsWith('ELECTRON_'))
                .sort(),
        );
    });
});
