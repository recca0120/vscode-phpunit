import {
    type FileCoverageData,
    TeamcityEvent,
    type TestCommand,
    TestRunner,
    TestRunnerEvent,
    type TestRunnerObserver,
    type TestRunnerProcess,
} from '@vscode-phpunit/phpunit';
import type { CancellationToken } from 'vscode-languageserver';
import type { RunEvent, RunParams } from './protocol';

const REPORTED_EVENTS = [
    TestRunnerEvent.line,
    TestRunnerEvent.error,
    TestRunnerEvent.close,
    ...Object.values(TeamcityEvent),
];

export class RunExecutor {
    constructor(
        private readonly command: TestCommand,
        private readonly observer: TestRunnerObserver,
        private readonly report: (event: RunEvent) => void,
    ) {}

    async start(
        { tests, knownTestIds }: Pick<RunParams, 'tests' | 'knownTestIds'>,
        cancellation: CancellationToken,
    ): Promise<FileCoverageData[]> {
        const runner = new TestRunner(knownTestIds);
        runner.observe(this.observer);
        runner.observe(this.reporter());
        const commands = await this.command.forTests(tests);
        const processes = commands.map((command) => runner.run(command));

        const cancelling = cancellation.onCancellationRequested(() => {
            for (const process of processes) {
                process.abort();
            }
        });
        try {
            await this.runInTurn(processes, cancellation);
        } finally {
            cancelling.dispose();
        }

        return (await Promise.all(processes.map((process) => process.readCoverage()))).flat();
    }

    private async runInTurn(
        processes: TestRunnerProcess[],
        cancellation: CancellationToken,
    ): Promise<void> {
        for (const process of processes) {
            if (cancellation.isCancellationRequested) {
                return;
            }
            await process.run();
        }
    }

    private reporter(): TestRunnerObserver {
        const reported = REPORTED_EVENTS.map((event) => [
            event,
            (result: unknown) => this.report({ event, result } as RunEvent),
        ]);

        return {
            ...Object.fromEntries(reported),
            run: (command) => this.report({ event: TestRunnerEvent.run, result: `${command}` }),
        };
    }
}
