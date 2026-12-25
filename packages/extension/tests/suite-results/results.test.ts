import * as assert from 'node:assert';
import { join } from 'node:path';
import * as vscode from 'vscode';
import {
    activateExtension,
    collectTestItemIds,
    findTestItem,
    recordTestRuns,
    waitUntil,
} from '../helper';

suite('results of PHPUnit features in the Test Explorer', () => {
    let ctrl: vscode.TestController;

    const folder = () => vscode.workspace.workspaceFolders?.[0] as vscode.WorkspaceFolder;
    const configure = async (setting: string, value: unknown) =>
        vscode.workspace
            .getConfiguration('phpunit', folder().uri)
            .update(setting, value, vscode.ConfigurationTarget.WorkspaceFolder);

    const openProject = async (directory: string, listedTest: string) => {
        const configuration = join(folder().uri.fsPath, directory, 'phpunit.xml');
        await configure('args', ['-c', configuration]);
        await vscode.commands.executeCommand('phpunit.reload');
        await waitUntil(
            () => findTestItem(ctrl.items, listedTest) !== undefined,
            `${listedTest} is listed`,
            15_000,
        );
    };

    const runAll = async () => {
        const recorder = recordTestRuns(ctrl);
        try {
            await vscode.commands.executeCommand('phpunit.run-all');
            await waitUntil(() => recorder.runs[0]?.ended, 'the run ends', 15_000);
        } finally {
            recorder.restore();
        }

        return recorder.runs[0];
    };

    const datasetsOf = (id: string) =>
        collectTestItemIds(ctrl.items)
            .filter((each) => each.startsWith(`${id} with `))
            .map((each) => each.slice(`${id} with `.length));

    suiteSetup(async () => {
        ctrl = (await activateExtension()).testController;
        await configure('phpunit', process.env.STUB_BINARY);
    });

    suiteTeardown(async () => {
        await configure('phpunit', undefined);
        await configure('args', undefined);
    });

    test('gives the tests of a class the result of its setUpBeforeClass', async () => {
        const failing = 'Failing Class (Regressions\\FailingClass)::One';
        await openProject('before-class', failing);

        const run = await runAll();

        assert.deepStrictEqual([...run.failedIds, ...run.erroredIds], [failing]);
        assert.match(run.messages.get(failing) ?? '', /no database/);
        assert.deepStrictEqual(run.skippedIds, ['Skipped Class (Regressions\\SkippedClass)::One']);
        assert.deepStrictEqual(run.passedIds, ['Working Class (Regressions\\WorkingClass)::One']);
    });

    test('shows one result for a repeated or retried test', async () => {
        const idOf = (name: string) => `Repeated (Regressions\\Repeated)::${name}`;
        await openProject('repeat-and-retry', idOf('Repeat fails'));

        const run = await runAll();

        assert.match(run.messages.get(idOf('Repeat fails')) ?? '', /repeat failed/);
        assert.match(run.messages.get(idOf('Retry fails')) ?? '', /retry failed/);
        assert.ok(run.passedIds.includes(idOf('Repeat passes')));
        assert.ok(!run.passedIds.includes(idOf('Repeat fails')));
        assert.deepStrictEqual([...new Set(run.skippedIds)], [idOf('Repeat skipped')]);
        assert.deepStrictEqual(datasetsOf(idOf('Repeat rows')), [
            'data set "one"',
            'data set "two"',
        ]);
    });

    test('lists the data sets of a closure in an attribute and runs them', async function () {
        const rows = 'Closure (Regressions\\Closure)::Rows';
        const datasets = ['data set "method"', 'data set #0', 'data set "closure"', 'data set #1'];
        await openProject('data-provider-closure', rows);
        assert.deepStrictEqual(datasetsOf(rows), datasets);

        if (process.env.RUNS_CLOSURES_IN_ATTRIBUTES !== 'true') {
            this.skip();
        }
        const run = await runAll();

        assert.deepStrictEqual(
            datasets.filter((dataset) => !run.passedIds.includes(`${rows} with ${dataset}`)),
            [],
        );
        assert.deepStrictEqual(datasetsOf(rows), datasets);
    });
});
