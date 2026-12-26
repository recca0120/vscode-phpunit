import type { OutputWriter } from '@vscode-phpunit/phpunit';
import stripAnsi from 'strip-ansi';
import type { OutputChannel } from 'vscode';

export class OutputChannelWriter implements OutputWriter {
    constructor(private outputChannel: Pick<OutputChannel, 'append' | 'appendLine'>) {}

    append(text: string): void {
        this.outputChannel.append(stripAnsi(text));
    }

    appendLine(text: string): void {
        this.outputChannel.appendLine(stripAnsi(text));
    }
}
