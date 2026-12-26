import * as assert from 'node:assert';
import * as vscode from 'vscode';
import { activateExtension, recordTestRuns, waitUntil } from '../helper';

suite('a test that prints an incomplete TeamCity message', () => {
    test('does not end the run', async () => {
        const { testController } = await activateExtension();
        await testController.resolveHandler?.(undefined);
        const recorder = recordTestRuns(testController);

        await vscode.commands.executeCommand('phpunit.run-all');
        await waitUntil(() => recorder.runs[0]?.ended, 'the run ends', 20_000);
        recorder.restore();

        assert.deepStrictEqual(recorder.runs[0].passedIds, ['A::It works']);
    });
});
