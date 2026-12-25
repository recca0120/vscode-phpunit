import * as assert from 'node:assert';
import * as vscode from 'vscode';
import {
    activateExtension,
    collectTestItemIds,
    type ExtensionApi,
    findTestItem,
    recordTestRuns,
    waitUntil,
} from '../helper';

const file = 'tests/Unit/TitleSymbolsTest.php';
const withDatasets = `${file}::it adds 1+1, (really)?`;

suite('running one Pest test whose title has regular expression symbols', () => {
    let api: ExtensionApi;

    suiteSetup(async () => {
        const settings = vscode.workspace.getConfiguration('phpunit');
        const target = vscode.ConfigurationTarget.Global;
        await settings.update('phpunit', process.env.STUB_BINARY, target);
        await settings.update('args', JSON.parse(process.env.STUB_ARGS ?? '[]'), target);
        api = await activateExtension();
        await vscode.commands.executeCommand('phpunit.reload');
        await waitUntil(
            () => collectTestItemIds(api.testController.items).includes(withDatasets),
            'the tests are listed',
            20_000,
        );
    });

    suiteTeardown(async () => {
        const settings = vscode.workspace.getConfiguration('phpunit');
        for (const key of ['phpunit', 'args']) {
            await settings.update(key, undefined, vscode.ConfigurationTarget.Global);
        }
    });

    for (const [id, expected] of [
        [`${file}::it is it ready?`, [`${file}::it is it ready?`]],
        [
            withDatasets,
            [
                withDatasets,
                `${withDatasets} with data set "(1)"`,
                `${withDatasets} with data set "(2)"`,
            ],
        ],
        [`${file}::it splits a|b`, [`${file}::it splits a|b`]],
        [`${file}::it raises a^b`, [`${file}::it raises a^b`]],
        [`${file}::it repeats a{2}`, [`${file}::it repeats a{2}`]],
        [`${file}::it divides a/b`, [`${file}::it divides a/b`]],
        [`${file}::it reads /** a comment */`, [`${file}::it reads /** a comment */`]],
    ] as const) {
        test(`passes only ${id}`, async () => {
            const item = findTestItem(api.testController.items, id);
            assert.ok(item);
            const { runs, restore } = recordTestRuns(api.testController);
            try {
                await api.testRunProfile.runHandler(
                    new vscode.TestRunRequest([item], undefined, api.testRunProfile),
                    new vscode.CancellationTokenSource().token,
                );
                await waitUntil(() => runs.some((each) => each.ended), 'the run ends', 20_000);
            } finally {
                restore();
            }

            assert.deepStrictEqual([...runs[0].passedIds].sort(), expected);
        });
    }
});
