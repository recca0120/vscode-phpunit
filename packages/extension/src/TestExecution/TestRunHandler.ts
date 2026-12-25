import {
    Mode,
    TestCommand,
    type TestDefinition,
    TestRunner,
    TestRunnerEvent,
    type TestRunnerProcess,
} from '@vscode-phpunit/phpunit';
import { inject, injectable } from 'inversify';
import {
    type CancellationToken,
    type Disposable,
    type TestController,
    type TestItem,
    type TestRun,
    TestRunProfileKind,
    type TestRunRequest,
    type WorkspaceFolder,
    workspace,
} from 'vscode';
import { Configuration } from '../Configuration';
import { ObserverFactory } from '../Observers';
import { Project } from '../Project';
import { TestTree } from '../TestTree';
import { TYPES } from '../types';
import { DebugSessionManager } from './DebugSessionManager';
import { FileCoverageAdapter } from './FileCoverageAdapter';
import { TestQueueBuilder } from './TestQueueBuilder';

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
        cancellation?: CancellationToken,
    ) {
        const launch = this.launchConfiguration();
        const command = await TestCommand.create(this.config, {
            cwd: this.project.root(),
            folder: this.workspaceFolder.uri.fsPath,
            mode: this.modeOf(request.profile?.kind),
            launch: launch && { port: launch.port },
        });

        await this.debugSession.wrap(
            command.debug(),
            async () => {
                const testRun = this.ctrl.createTestRun(request);
                await this.runTestQueue(command, testRun, request, include, cancellation);
            },
            launch?.name,
        );

        if (request.continuous) {
            return;
        }

        this.previousRequest = request;
        this.lastRunAt = Date.now();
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

    private modeOf(profileKind?: TestRunProfileKind): Mode | undefined {
        switch (profileKind) {
            case TestRunProfileKind.Debug:
                return Mode.debug;
            case TestRunProfileKind.Coverage:
                return Mode.coverage;
            default:
                return undefined;
        }
    }

    private async runTestQueue(
        command: TestCommand,
        testRun: TestRun,
        request: TestRunRequest,
        include?: readonly TestItem[],
        cancellation?: CancellationToken,
    ) {
        const items = include ?? request.include;
        const queue = items
            ? await this.testQueueBuilder.build(items, request, undefined, testRun)
            : await this.testQueueBuilder.buildFromCollection(this.ctrl.items, request, testRun);

        const runner = new TestRunner([...queue.keys()].map(({ id }) => id));
        for (const observer of this.observerFactory.create(queue, testRun)) {
            runner.observe(observer);
        }
        runner.emit(TestRunnerEvent.start, undefined);

        let cancellationListener: Disposable | undefined;
        try {
            const processes = await this.createProcesses(runner, command, items);
            cancellationListener = cancellation?.onCancellationRequested(() => {
                for (const process of processes) {
                    process.abort();
                }
            });

            await this.runProcesses(processes, cancellation);
            if (cancellation?.isCancellationRequested) {
                runner.emit(TestRunnerEvent.abort, undefined);
            }
            await this.collectCoverage(processes, testRun);
        } finally {
            cancellationListener?.dispose();
            runner.emit(TestRunnerEvent.done, undefined);
        }
    }

    private async collectCoverage(processes: TestRunnerProcess[], testRun: TestRun) {
        const coverages = await Promise.all(processes.map((process) => process.readCoverage()));
        for (const data of coverages.flat()) {
            testRun.addCoverage(new FileCoverageAdapter(data));
        }
    }

    private async runProcesses(
        processes: TestRunnerProcess[],
        cancellation?: CancellationToken,
    ): Promise<void> {
        for (const process of processes) {
            if (cancellation?.isCancellationRequested) {
                break;
            }

            await process.run();
        }
    }

    private async createProcesses(
        runner: TestRunner,
        command: TestCommand,
        include: readonly TestItem[] | undefined,
    ) {
        const definitions = include
            ?.map((testItem) => this.testTree.definitionOf(testItem))
            .filter((testDef): testDef is TestDefinition => testDef !== undefined);
        const commands = await command.forTests(definitions);

        return commands.map((configured) => runner.run(configured));
    }
}
