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

const names = 'tests/Unit/DatasetNamesTest.php';
const describes = 'tests/Unit/DescribeNamesTest.php';
const parents = [
    `${names}::it adds numbers`,
    `${names}::it adds 1+1, (really)?`,
    `${names}::it greets a user`,
    `${names}::it 計算加總`,
    `${describes}::\`something\` → it takes data`,
    `${describes}::\`Big Thing\` → it takes data`,
    `${describes}::\`a-b\` → it takes data`,
    `${describes}::\`購物車\` → it 可以結帳`,
].sort();

suite(`Pest ${process.env.STUB_VERSION} tests that have data sets`, () => {
    let api: ExtensionApi;

    const run = async (include?: vscode.TestItem[]) => {
        const { runs, restore } = recordTestRuns(api.testController);
        try {
            await api.testRunProfile.runHandler(
                new vscode.TestRunRequest(include, undefined, api.testRunProfile),
                new vscode.CancellationTokenSource().token,
            );
            await waitUntil(() => runs.some((each) => each.ended), 'the run ends', 20_000);
        } finally {
            restore();
        }

        return runs[0].passedIds.filter((id) => parents.includes(id)).sort();
    };

    suiteSetup(async () => {
        const settings = vscode.workspace.getConfiguration('phpunit');
        const target = vscode.ConfigurationTarget.Global;
        await settings.update('phpunit', process.env.STUB_BINARY, target);
        await settings.update('args', JSON.parse(process.env.STUB_ARGS ?? '[]'), target);
        api = await activateExtension();
        await vscode.commands.executeCommand('phpunit.reload');
        await waitUntil(
            () => {
                const ids = collectTestItemIds(api.testController.items);
                return parents.every((id) => ids.includes(id));
            },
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

    test('passes every one of them when everything runs', async () => {
        assert.deepStrictEqual(await run(), parents);
    });

    for (const id of parents.filter((each) => !each.includes('?'))) {
        test(`passes ${id} when only it runs`, async () => {
            const item = findTestItem(api.testController.items, id);
            assert.ok(item);

            assert.deepStrictEqual(await run([item]), [id]);
        });
    }
});
