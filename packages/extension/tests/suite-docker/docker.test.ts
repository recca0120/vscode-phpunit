import * as assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as vscode from 'vscode';
import {
    activateExtension,
    collectTestItemIds,
    type ExtensionApi,
    findTestItem,
    recordTestRuns,
    waitUntil,
} from '../helper';

const image = process.env.E2E_DOCKER_IMAGE ?? '';
const container = process.env.DOCKER_CONTAINER ?? '';
const vendor = process.env.DOCKER_VENDOR ?? '';

const docker = (...args: string[]) => execFileSync('docker', args, { encoding: 'utf8' });

const removeContainer = () => {
    try {
        execFileSync('docker', ['rm', '-f', container], { stdio: 'ignore' });
    } catch {
        return;
    }
};

suite('running the tests in a Docker container', () => {
    let api: ExtensionApi;
    let ctrl: vscode.TestController;
    let root: string;

    const startContainer = () => {
        const user = process.getuid ? ['--user', `${process.getuid()}:${process.getgid?.()}`] : [];
        docker(
            ...['run', '--detach', '--rm', '--name', container, ...user],
            ...['--volume', `${root}:/app`, '--volume', `${vendor}:/app/vendor:ro`],
            ...['--workdir', '/app', image, 'sleep', '600'],
        );
    };

    const runWith = async (run: () => Thenable<unknown>) => {
        const recorder = recordTestRuns(ctrl);
        try {
            await run();
            await waitUntil(() => recorder.runs[0]?.ended, 'the run ends', 45_000);
        } finally {
            recorder.restore();
        }

        return recorder.runs[0];
    };

    suiteSetup(async () => {
        removeContainer();
        root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? '';
        api = await activateExtension();
        ctrl = api.testController;
        await ctrl.resolveHandler?.(undefined);
    });

    suiteTeardown(removeContainer);

    test('lists the tests before the container is started', async () => {
        await waitUntil(() => ctrl.items.size > 0, 'the tests are listed', 15_000);

        assert.deepStrictEqual(collectTestItemIds(ctrl.items).sort(), [
            'Calculator',
            'Calculator::Adds',
            'Calculator::Fails',
            'Waiting',
            'Waiting::Waits',
        ]);
        startContainer();
    });

    test('shows the results and the local file of a failure', async () => {
        const run = await runWith(() => vscode.commands.executeCommand('phpunit.run-all'));

        assert.deepStrictEqual(run.passedIds.sort(), ['Calculator::Adds', 'Waiting::Waits']);
        assert.deepStrictEqual(run.failedIds, ['Calculator::Fails']);
        assert.deepStrictEqual(run.failureLocations.get('Calculator::Fails'), {
            file: vscode.Uri.file(join(root, 'tests/CalculatorTest.php')).toString(),
            line: 15,
        });
    });

    test('shows the coverage on the local files', async () => {
        const run = await runWith(() => vscode.commands.executeCommand('testing.coverageAll'));

        assert.deepStrictEqual(
            run.coverage.map(({ uri, declarationCoverage }) => [
                uri.toString(),
                declarationCoverage?.covered,
                declarationCoverage?.total,
            ]),
            [[vscode.Uri.file(join(root, 'src/Calculator.php')).toString(), 1, 2]],
        );
    });

    test('ends the run when it is cancelled', async () => {
        const waits = findTestItem(ctrl.items, 'Waiting::Waits') as vscode.TestItem;
        const cancellation = new vscode.CancellationTokenSource();
        const isRunning = () => docker('top', container).includes('vendor/bin/phpunit');
        const waitFile = join(root, 'wait');
        writeFileSync(waitFile, '');

        try {
            const run = await runWith(async () => {
                const finished = api.testRunProfile.runHandler(
                    new vscode.TestRunRequest([waits]),
                    cancellation.token,
                );
                await waitUntil(isRunning, 'PHPUnit runs in the container', 20_000);
                cancellation.cancel();
                await finished;
            });

            assert.deepStrictEqual(run.skippedIds, ['Waiting::Waits']);
            assert.deepStrictEqual([...run.passedIds, ...run.failedIds, ...run.erroredIds], []);
        } finally {
            rmSync(waitFile, { force: true });
        }
    });
});
