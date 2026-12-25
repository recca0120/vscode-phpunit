import { RunObservers, type TestDefinition, TestRunnerEvent } from '@vscode-phpunit/phpunit';
import { inject, injectable } from 'inversify';
import type { RunParams } from 'phpunit-language-server/protocol';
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
            const mode =
                request.profile?.kind === TestRunProfileKind.Coverage ? 'coverage' : undefined;
            await this.runQueue({ mode }, request, include, cancellation);
        }

        if (request.continuous) {
            return;
        }

        this.previousRequest = request;
        this.lastRunAt = Date.now();
    }

    private async debug(
        request: TestRunRequest,
        include: readonly TestItem[] | undefined,
        cancellation: CancellationToken,
    ) {
        const launch = this.launchConfiguration();
        const port = await this.client.debugPort(
            this.workspaceFolder.uri,
            launch && { port: launch.port },
        );

        await this.debugSession.wrap(
            { isEnabled: () => true, port },
            () =>
                this.runQueue({ mode: 'debug', launch: { port } }, request, include, cancellation),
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
        options: Pick<RunParams, 'mode' | 'launch'>,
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

        const observers = new RunObservers();
        const notRunByOnly = new Set<string>();
        for (const observer of this.observerFactory.create(queue, testRun, notRunByOnly)) {
            observers.observe(observer);
        }
        observers.emit(TestRunnerEvent.start, undefined);

        try {
            const result = await this.client.run(
                this.workspaceFolder.uri,
                { ...options, tests: this.definitionsOf(items), knownTestIds },
                ({ event, result }) => observers.emit(event, result as never),
                cancellation,
            );
            if (cancellation.isCancellationRequested) {
                observers.emit(TestRunnerEvent.abort, undefined);
            }
            for (const id of result.notRunByOnly) {
                notRunByOnly.add(id);
            }
            for (const data of result.coverage) {
                testRun.addCoverage(new FileCoverageAdapter(data));
            }
        } catch (error) {
            if (!(error instanceof ServerStoppedError)) {
                throw error;
            }
            observers.emit(TestRunnerEvent.abort, undefined);
            window.showErrorMessage(
                l10n.t(
                    'PHPUnit: The language server stopped during the run. Tests without a result are shown as skipped.',
                ),
            );
        } finally {
            observers.emit(TestRunnerEvent.done, undefined);
        }
    }

    private definitionsOf(items: readonly TestItem[] | undefined): TestDefinition[] | undefined {
        return items
            ?.map((testItem) => this.testTree.definitionOf(testItem))
            .filter((testDef): testDef is TestDefinition => testDef !== undefined);
    }
}
