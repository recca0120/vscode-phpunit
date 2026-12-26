import {
    type FileCoverageData,
    type RunCommand,
    Runner,
    RunnerEvent,
    type RunnerProcess,
    type RunObserver,
    TeamcityEvent,
} from '@vscode-phpunit/phpunit';
import type { CancellationToken } from 'vscode-languageserver';
import type { RunEvent, RunParams } from './protocol';

const REPORTED_EVENTS = [
    RunnerEvent.line,
    RunnerEvent.error,
    RunnerEvent.close,
    ...Object.values(TeamcityEvent),
];

export class RunExecutor {
    constructor(
        private readonly command: RunCommand,
        private readonly observer: RunObserver,
        private readonly report: (event: RunEvent) => void,
    ) {}

    async start(
        { tests, knownTestIds }: Pick<RunParams, 'tests' | 'knownTestIds'>,
        cancellation: CancellationToken,
    ): Promise<FileCoverageData[]> {
        const runner = new Runner(knownTestIds);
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
        processes: RunnerProcess[],
        cancellation: CancellationToken,
    ): Promise<void> {
        for (const process of processes) {
            if (cancellation.isCancellationRequested) {
                return;
            }
            await process.run();
        }
    }

    private reporter(): RunObserver {
        const reported = REPORTED_EVENTS.map((event) => [
            event,
            (result: unknown) => this.report({ event, result } as RunEvent),
        ]);

        return {
            ...Object.fromEntries(reported),
            run: (command) => this.report({ event: RunnerEvent.run, result: `${command}` }),
        };
    }
}
