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

const file = 'modules/datasets/tests/DatasetNamesTest.php';
const datasets = [
    `${file}::it adds 1+1, (really)? with data set "(1)"`,
    `${file}::it adds 1+1, (really)? with data set "(2)"`,
    `${file}::it adds numbers with data set "dataset "one""`,
    `${file}::it adds numbers with data set "dataset "two""`,
    `${file}::it greets a user with data set "('Ann')"`,
    `${file}::it greets a user with data set "('Bob')"`,
    `${file}::it 計算加總 with data set "(1)"`,
    `${file}::it 計算加總 with data set "(2)"`,
].sort();

suite('Pest v1 data sets', () => {
    let ctrl: vscode.TestController;
    let api: ExtensionApi;

    const ids = () => collectTestItemIds(ctrl.items).sort();
    const listed = () => datasets.every((id) => ids().includes(id));
    const run = async (include?: vscode.TestItem[]) => {
        const { runs, restore } = recordTestRuns(ctrl);
        const cancellation = new vscode.CancellationTokenSource();
        try {
            await api.testRunProfile.runHandler(
                new vscode.TestRunRequest(include, undefined, api.testRunProfile),
                cancellation.token,
            );
            await waitUntil(() => runs.some((recorded) => recorded.ended), 'the run ends', 20_000);
        } finally {
            cancellation.dispose();
            restore();
        }

        return runs[0];
    };

    suiteSetup(async () => {
        const settings = vscode.workspace.getConfiguration('phpunit');
        const target = vscode.ConfigurationTarget.Global;
        await settings.update('php', process.env.PEST_V1_PHP, target);
        await settings.update('phpunit', 'vendor/bin/pest', target);
        await settings.update(
            'args',
            ['-c', 'phpunit.datasets.xml', '--test-directory=modules/datasets/tests'],
            target,
        );
        api = await activateExtension();
        ctrl = api.testController;
        await vscode.commands.executeCommand('phpunit.reload');
        await waitUntil(listed, 'the data sets are listed', 20_000);
    });

    suiteTeardown(async () => {
        const settings = vscode.workspace.getConfiguration('phpunit');
        for (const key of ['php', 'phpunit', 'args']) {
            await settings.update(key, undefined, vscode.ConfigurationTarget.Global);
        }
    });

    test('passes the listed data sets without adding others', async () => {
        const discovered = ids();

        const recorded = await run();

        assert.deepStrictEqual(ids(), discovered);
        assert.deepStrictEqual(
            recorded.passedIds.filter((id) => id.includes(' with ')).sort(),
            datasets,
        );
    });

    test('runs a single data set after Pest has reported it', async () => {
        await run();
        const id = `${file}::it adds numbers with data set "dataset "one""`;
        const item = findTestItem(ctrl.items, id);
        assert.ok(item);

        const recorded = await run([item]);

        assert.deepStrictEqual(recorded.passedIds, [id]);
    });
});
