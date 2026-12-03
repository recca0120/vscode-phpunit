import * as assert from 'node:assert';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import * as vscode from 'vscode';
import { activateExtension, type ExtensionApi, recordTestRuns, waitUntil } from '../helper';

suite('Test Explorer features in a multi-root workspace', () => {
    let api: ExtensionApi;
    let ctrl: vscode.TestController;

    const leaves = (items: vscode.TestItemCollection = ctrl.items): vscode.TestItem[] => {
        const found: vscode.TestItem[] = [];
        items.forEach((item) => {
            found.push(...(item.children.size > 0 ? leaves(item.children) : [item]));
        });
        return found;
    };
    const nameOf = (item: vscode.TestItem) => item.label.replace(/^\$\([^)]+\)\s*/, '');
    const byLabel = (label: string) => leaves().find((item) => nameOf(item) === label);
    const folder = (name: string) => {
        let found: vscode.TestItem | undefined;
        ctrl.items.forEach((item) => {
            if (nameOf(item) === name) {
                found = item;
            }
        });
        return found;
    };
    const folderPath = (name: string) =>
        vscode.workspace.workspaceFolders?.find((each) => each.name === name)?.uri.fsPath ?? '';

    const runAll = async (command: string) => {
        const recorder = recordTestRuns(ctrl);
        try {
            for (let attempt = 0; attempt < 3 && recorder.runs.length === 0; attempt++) {
                await vscode.commands.executeCommand(command);
                await waitUntil(() => recorder.runs.length > 0, 'a run starts', 5_000).catch(
                    () => undefined,
                );
            }
            await waitUntil(
                () => recorder.runs.length >= 2 && recorder.runs.every((run) => run.ended),
                'the runs of both folders end',
                45_000,
            );
        } finally {
            recorder.restore();
        }
        return recorder.runs;
    };

    suiteSetup(async () => {
        api = await activateExtension();
        ctrl = api.testController;
        await ctrl.resolveHandler?.(undefined);
        await waitUntil(
            () => ['test_adds', 'test_fails', 'test_errors', 'test_it_works'].every(byLabel),
            'the tests of both folders are listed',
            20_000,
        );
    });

    test('reports a thrown exception as errored and a failed assertion as failed', async () => {
        const runs = await runAll('phpunit.run-all');

        assert.deepStrictEqual(
            runs.flatMap((run) => run.erroredIds),
            [byLabel('test_errors')?.id],
        );
        assert.deepStrictEqual(
            runs.flatMap((run) => run.failedIds),
            [byLabel('test_fails')?.id],
        );
    });

    test('reports the coverage of every method of a covered class', async () => {
        const runs = await runAll('testing.coverageAll');
        const recorded = runs.find((run) =>
            run.coverage.some((each) => each.uri.fsPath.endsWith('Calculator.php')),
        );
        assert.ok(recorded, 'a run reports the coverage of Calculator.php');
        const fileCoverage = recorded.coverage.find((each) =>
            each.uri.fsPath.endsWith('Calculator.php'),
        ) as vscode.FileCoverage;

        const details =
            (await recorded.request.profile?.loadDetailedCoverage?.(
                recorded.run,
                fileCoverage,
                new vscode.CancellationTokenSource().token,
            )) ?? [];

        assert.deepStrictEqual(
            details
                .filter((detail) => detail instanceof vscode.DeclarationCoverage)
                .map((detail) => [
                    (detail as vscode.DeclarationCoverage).name,
                    Boolean(detail.executed),
                ]),
            [
                ['add', true],
                ['subtract', false],
            ],
        );
        assert.deepStrictEqual(
            [fileCoverage.declarationCoverage?.covered, fileCoverage.declarationCoverage?.total],
            [1, 2],
        );
    });

    test('shows each folder as busy while its tests are reloaded', async () => {
        const seen = new Set<string>();
        const timer = setInterval(() => {
            ctrl.items.forEach((item) => {
                if (item.busy) {
                    seen.add(nameOf(item));
                }
            });
        }, 1);
        try {
            await vscode.commands.executeCommand('phpunit.reload');
            await waitUntil(
                () =>
                    ['a', 'b'].every((name) => folder(name)?.busy === false) &&
                    !!byLabel('test_adds'),
                'both folders finish reloading',
                20_000,
            );
        } finally {
            clearInterval(timer);
        }

        assert.deepStrictEqual([...seen].sort(), ['a', 'b']);
    });

    test('marks the results of a changed test file as outdated', async () => {
        const invalidated: string[] = [];
        const invalidate = ctrl.invalidateTestResults;
        ctrl.invalidateTestResults = (items) => {
            for (const item of [items ?? []].flat()) {
                invalidated.push(item.id);
            }
            invalidate.call(ctrl, items);
        };
        const file = join(folderPath('a'), 'tests', 'CalculatorTest.php');
        const content = await readFile(file, 'utf8');
        try {
            await writeFile(file, content.replace('add(1, 2)', 'add(2, 1)'));
            await waitUntil(
                () => invalidated.includes(byLabel('test_adds')?.parent?.id ?? ''),
                'the tests of the changed file are marked outdated',
                15_000,
            );
        } finally {
            ctrl.invalidateTestResults = invalidate;
            await writeFile(file, content);
        }
    });

    test('shows a malformed phpunit.xml on its folder until it is fixed', async () => {
        const file = join(folderPath('b'), 'phpunit.xml');
        const original = await readFile(file, 'utf8');
        try {
            await writeFile(file, original.replace('</phpunit>', ''));
            await waitUntil(
                () => String(folder('b')?.error ?? '').includes('phpunit.xml'),
                'the folder shows the XML error',
                15_000,
            );
            assert.strictEqual(byLabel('test_it_works'), undefined);
        } finally {
            await writeFile(file, original);
        }

        await waitUntil(
            () => folder('b')?.error === undefined && !!byLabel('test_it_works'),
            'the error clears and the tests come back',
            15_000,
        );
    });

    test('opens the extension settings from the run profile', async () => {
        assert.ok(api.testRunProfile.configureHandler, 'the run profile has a configure handler');

        api.testRunProfile.configureHandler();

        await waitUntil(
            () => vscode.window.tabGroups.activeTabGroup.activeTab?.label === 'Settings',
            'the settings editor opens',
            10_000,
        );
    });
});
