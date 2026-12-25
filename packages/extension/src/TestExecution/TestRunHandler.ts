import {
    type FileCoverageData,
    Mode,
    TestCommand,
    type TestDefinition,
    TestRunner,
    TestRunnerEvent,
} from '@vscode-phpunit/phpunit';
import { inject, injectable } from 'inversify';
import {
    type CancellationToken,
    CancellationTokenSource,
    l10n,
    type TestController,
    type TestItem,
    TestRunProfileKind,
    type TestRunRequest,
    type WorkspaceFolder,
    window,
    workspace,
} from 'vscode';
import { Configuration } from '../Configuration';
import { PHPUnitClient, ServerStoppedError } from '../LanguageClient/PHPUnitClient';
import { ObserverFactory } from '../Observers';
import { Project } from '../Project';
import { TestTree } from '../TestTree';
import { TYPES } from '../types';
import { DebugSessionManager } from './DebugSessionManager';
import { FileCoverageAdapter } from './FileCoverageAdapter';
import { TestQueueBuilder } from './TestQueueBuilder';

type SelectedTests = { tests?: TestDefinition[]; knownTestIds: string[] };

type RunTests = (runner: TestRunner, selected: SelectedTests) => Promise<FileCoverageData[]>;

@injectable()
export class TestRunHandler {
    private previousRequest: TestRunRequest | undefined;
    private lastRunAt = 0;

    constructor(
        @inject(TYPES.TestController) private ctrl: TestController,
        @inject(Configuration) private config: Configuration,
        @inject(Project) private project: Project,
        @inject(TYPES.WorkspaceFolder) private workspaceFolder: WorkspaceFolder,
        @inject(TestTree) private testTree: TestTree,
        @inject(ObserverFactory) private observerFactory: ObserverFactory,
        @inject(TestQueueBuilder) private testQueueBuilder: TestQueueBuilder,
        @inject(DebugSessionManager) private debugSession: DebugSessionManager,
        @inject(PHPUnitClient) private client: PHPUnitClient,
    ) {}

    getPreviousRequest() {
        return this.previousRequest;
    }

    getLastRunAt() {
        return this.lastRunAt;
    }

    async startTestRun(
        request: TestRunRequest,
        include?: readonly TestItem[],
        cancellation: CancellationToken = new CancellationTokenSource().token,
    ) {
        if (request.profile?.kind === TestRunProfileKind.Debug) {
            await this.debug(request, include, cancellation);
        } else {
            await this.runOnServer(request, include, cancellation);
        }

        if (request.continuous) {
            return;
        }

        this.previousRequest = request;
        this.lastRunAt = Date.now();
    }

    private async runOnServer(
        request: TestRunRequest,
        include: readonly TestItem[] | undefined,
        cancellation: CancellationToken,
    ) {
        const coverage = request.profile?.kind === TestRunProfileKind.Coverage;
        const run: RunTests = (runner, selected) =>
            this.client.run(
                this.workspaceFolder.uri,
                { ...selected, coverage },
                ({ event, result }) => runner.emit(event, result as never),
                cancellation,
            );

        await this.runQueue(run, request, include, cancellation);
    }

    private async debug(
        request: TestRunRequest,
        include: readonly TestItem[] | undefined,
        cancellation: CancellationToken,
    ) {
        const launch = this.launchConfiguration();
        const command = await TestCommand.create(this.config, {
            cwd: this.project.root(),
            folder: this.workspaceFolder.uri.fsPath,
            mode: Mode.debug,
            launch: launch && { port: launch.port },
        });
        const run: RunTests = async (runner, { tests }) => {
            await this.runHere(runner, await command.forTests(tests), cancellation);

            return [];
        };

        await this.debugSession.wrap(
            command.debug(),
            () => this.runQueue(run, request, include, cancellation),
            launch?.name,
        );
    }

    private launchConfiguration(): { name: string; port?: number } | undefined {
        const name = this.config.get('debuggerConfig') as string | undefined;
        if (!name) {
            return undefined;
        }

        const configurations =
            workspace
                .getConfiguration('launch', this.workspaceFolder.uri)
                .get<{ name: string; port?: number }[]>('configurations') ?? [];

        return configurations.find((configuration) => configuration.name === name) ?? { name };
    }

    private async runQueue(
        run: RunTests,
        request: TestRunRequest,
        include: readonly TestItem[] | undefined,
        cancellation: CancellationToken,
    ) {
        const testRun = this.ctrl.createTestRun(request);
        const items = include ?? request.include;
        const queue = items
            ? await this.testQueueBuilder.build(items, request, undefined, testRun)
            : await this.testQueueBuilder.buildFromCollection(this.ctrl.items, request, testRun);
        const knownTestIds = [...queue.keys()].map(({ id }) => id);

        const runner = new TestRunner(knownTestIds);
        for (const observer of this.observerFactory.create(queue, testRun)) {
            runner.observe(observer);
        }
        runner.emit(TestRunnerEvent.start, undefined);

        try {
            const coverage = await run(runner, { tests: this.definitionsOf(items), knownTestIds });
            if (cancellation.isCancellationRequested) {
                runner.emit(TestRunnerEvent.abort, undefined);
            }
            for (const data of coverage) {
                testRun.addCoverage(new FileCoverageAdapter(data));
            }
        } catch (error) {
            if (!(error instanceof ServerStoppedError)) {
                throw error;
            }
            runner.emit(TestRunnerEvent.abort, undefined);
            window.showErrorMessage(
                l10n.t(
                    'PHPUnit: The language server stopped during the run. Tests without a result are shown as skipped.',
                ),
            );
        } finally {
            runner.emit(TestRunnerEvent.done, undefined);
        }
    }

    private definitionsOf(items: readonly TestItem[] | undefined): TestDefinition[] | undefined {
        return items
            ?.map((testItem) => this.testTree.definitionOf(testItem))
            .filter((testDef): testDef is TestDefinition => testDef !== undefined);
    }

    private async runHere(
        runner: TestRunner,
        commands: TestCommand[],
        cancellation: CancellationToken,
    ): Promise<void> {
        const processes = commands.map((command) => runner.run(command));
        const cancelling = cancellation.onCancellationRequested(() => {
            for (const process of processes) {
                process.abort();
            }
        });
        try {
            for (const process of processes) {
                if (cancellation.isCancellationRequested) {
                    return;
                }
                await process.run();
            }
        } finally {
            cancelling.dispose();
        }
    }
}
