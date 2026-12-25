import type {
    ProcessCommand,
    TestFailed,
    TestFinished,
    TestIgnored,
    TestRunnerObserver,
    TestStarted,
} from '@vscode-phpunit/phpunit';
import stripAnsi from 'strip-ansi';
import type { OutputChannel, TestItem } from 'vscode';
import type { Configuration } from '../Configuration';

export class DebugOutputObserver implements TestRunnerObserver {
    private hasClearedCurrentRequest = false;

    constructor(
        private writer: OutputChannel,
        private configuration: Pick<Configuration, 'get'>,
        private testItemById: Map<string, TestItem>,
    ) {}

    run(command: ProcessCommand): void {
        this.clearOutputOnRun();
        this.writer.appendLine(stripAnsi(command.toString()));

        if (this.testItemById.size > 0) {
            this.writer.appendLine('[Queue]');
            for (const id of this.testItemById.keys()) {
                this.writer.appendLine(`  ${id}`);
            }
        }
    }

    error(error: string): void {
        this.writer.appendLine(stripAnsi(error));
    }

    testStarted(result: TestStarted): void {
        this.logResult('testStarted', result);
    }

    testFinished(result: TestFinished): void {
        this.logResult('testFinished', result);
    }

    testFailed(result: TestFailed): void {
        this.logResult('testFailed', result);
    }

    testIgnored(result: TestIgnored): void {
        this.logResult('testIgnored', result);
    }

    private logResult(
        event: string,
        result: {
            id: string;
            name: string;
            locationHint: string;
            file?: string;
            displayFile?: string;
        },
    ) {
        const found = this.testItemById.has(result.id);
        this.writer.appendLine(`[${event}] ${result.name}`);
        this.writer.appendLine(`  id           : ${result.id}`);
        this.writer.appendLine(`  locationHint : ${result.locationHint}`);
        if (result.file) {
            this.writer.appendLine(`  file         : ${result.displayFile ?? result.file}`);
        }
        this.writer.appendLine(`  find()       : ${found ? '✓ found' : '✗ not found'}`);
    }

    private clearOutputOnRun() {
        if (this.hasClearedCurrentRequest) {
            return;
        }

        if (this.configuration.get('clearDebugOutputOnRun') === true) {
            this.writer.clear();
        }

        this.hasClearedCurrentRequest = true;
    }
}
