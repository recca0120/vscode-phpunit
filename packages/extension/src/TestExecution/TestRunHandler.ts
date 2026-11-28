import {
    type TestCommand,
    type TestDefinition,
    TestRunner,
    TestRunnerEvent,
    type TestRunnerProcess,
} from '@vscode-phpunit/phpunit';
import { inject, injectable } from 'inversify';
import type {
    CancellationToken,
    Disposable,
    TestController,
    TestItem,
    TestRun,
    TestRunRequest,
} from 'vscode';
import { ObserverFactory } from '../Observers';
import { TestTree } from '../TestTree';
import { TYPES } from '../types';
import { DebugSessionManager } from './DebugSessionManager';
import { FileCoverageAdapter } from './FileCoverageAdapter';
import { TestCommandFactory } from './TestCommandFactory';
import { TestQueueBuilder } from './TestQueueBuilder';

@injectable()
export class TestRunHandler {
    private previousRequest: TestRunRequest | undefined;
    private lastRunAt = 0;

    constructor(
        @inject(TYPES.TestController) private ctrl: TestController,
        @inject(TestCommandFactory) private testCommandFactory: TestCommandFactory,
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
        const command = await this.testCommandFactory.create(request.profile?.kind);

        await this.debugSession.wrap(command.debug(), async () => {
            const testRun = this.ctrl.createTestRun(request);
            await this.runTestQueue(command, testRun, request, include, cancellation);
        });

        if (request.continuous) {
            return;
        }

        this.previousRequest = request;
        this.lastRunAt = Date.now();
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

        const runner = new TestRunner();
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
        for (const process of processes) {
            const coverageData = await process.readCoverage();
            for (const data of coverageData) {
                testRun.addCoverage(new FileCoverageAdapter(data));
            }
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
