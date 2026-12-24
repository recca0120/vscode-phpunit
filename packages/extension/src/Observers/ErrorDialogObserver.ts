import {
    type IConfiguration,
    requiredPestBinary,
    StartupProblem,
    type TestRunnerObserver,
} from '@vscode-phpunit/phpunit';
import stripAnsi from 'strip-ansi';
import { type OutputChannel, window } from 'vscode';
import { StartupProblemDialog } from './StartupProblemDialog';

export class ErrorDialogObserver implements TestRunnerObserver {
    constructor(
        private configuration: IConfiguration,
        private outputChannel?: OutputChannel,
    ) {}

    async error(error: string) {
        error = stripAnsi(error);
        const command = requiredPestBinary(error);
        if (command) {
            const message = `Update "phpunit.phpunit" to ${command} ?`;
            const options = { modal: true, detail: error };
            const selection = await window.showWarningMessage(message, options, 'Yes');
            if (selection === 'Yes') {
                await this.configuration.update('phpunit', command);
            }
            return;
        }

        const problem = StartupProblem.from(error);
        if (problem) {
            await new StartupProblemDialog(problem, this.outputChannel).show();
            return;
        }

        await window.showErrorMessage(error);
    }
}
