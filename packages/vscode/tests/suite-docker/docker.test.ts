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

    suite('cancelling a run', () => {
        const running = () =>
            docker('top', container)
                .split('\n')
                .filter((line) => line.includes('/bin/p') || line.includes('phpunit-wrapper'));
        const cancelWhen = async (isReady: () => boolean) => {
            const waits = findTestItem(ctrl.items, 'Waiting::Waits') as vscode.TestItem;
            const cancellation = new vscode.CancellationTokenSource();

            return runWith(async () => {
                const finished = api.testRunProfile.runHandler(
                    new vscode.TestRunRequest([waits]),
                    cancellation.token,
                );
                await waitUntil(isReady, 'the tests run in the container', 20_000);
                cancellation.cancel();
                await finished;
            });
        };

        setup(() => writeFileSync(join(root, 'wait'), ''));

        teardown(async () => {
            rmSync(join(root, 'wait'), { force: true });
            await vscode.workspace
                .getConfiguration('phpunit', vscode.Uri.file(root))
                .update('phpunit', 'vendor/bin/phpunit', vscode.ConfigurationTarget.Workspace);
        });

        test('stops PHPUnit in the container, but not the tests of somebody else', async () => {
            const other = 'other.xml';
            docker(
                ...['exec', '--detach', container, 'php', 'vendor/bin/phpunit'],
                ...['--teamcity', '--filter=test_waits', '--log-junit', `/tmp/${other}`],
            );
            await waitUntil(() => running().length === 1, 'the other tests run', 20_000);

            const run = await cancelWhen(() => running().length === 2);

            assert.deepStrictEqual(run.skippedIds, ['Waiting::Waits']);
            assert.deepStrictEqual([...run.passedIds, ...run.failedIds, ...run.erroredIds], []);
            await waitUntil(() => running().length === 1, 'PHPUnit stops', 10_000);
            assert.ok(running()[0].includes(other));

            rmSync(join(root, 'wait'));
            await waitUntil(() => running().length === 0, 'the other tests end', 10_000);
        });

        test('stops every process of ParaTest', async () => {
            await vscode.workspace
                .getConfiguration('phpunit', vscode.Uri.file(root))
                .update('phpunit', 'vendor/bin/paratest', vscode.ConfigurationTarget.Workspace);
            const recorder = recordTestRuns(ctrl);
            const cancellation = new vscode.CancellationTokenSource();
            try {
                const finished = api.testRunProfile.runHandler(
                    new vscode.TestRunRequest(),
                    cancellation.token,
                );
                await waitUntil(
                    () => recorder.runs[0]?.passedIds.includes('Calculator::Adds'),
                    'the first result arrives',
                    20_000,
                );
                assert.ok(running().length >= 2, running().join('\n'));
                cancellation.cancel();
                await finished;
            } finally {
                recorder.restore();
            }

            await waitUntil(() => running().length === 0, 'ParaTest stops', 10_000);
        });
    });
});
