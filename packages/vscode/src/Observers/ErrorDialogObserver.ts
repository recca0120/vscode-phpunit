import {
    requiredPestBinary,
    StartupProblem,
    type TestRunnerObserver,
} from '@vscode-phpunit/phpunit';
import stripAnsi from 'strip-ansi';
import { l10n, type OutputChannel, window } from 'vscode';
import type { Configuration } from '../Configuration';
import { StartupProblemDialog } from './StartupProblemDialog';

export class ErrorDialogObserver implements TestRunnerObserver {
    constructor(
        private configuration: Pick<Configuration, 'update'>,
        private outputChannel?: OutputChannel,
    ) {}

    async error(error: string) {
        error = stripAnsi(error);
        const command = requiredPestBinary(error);
        if (command) {
            const message = l10n.t('Update "phpunit.phpunit" to {0} ?', command);
            const options = { modal: true, detail: error };
            const yes = l10n.t('Yes');
            const selection = await window.showWarningMessage(message, options, yes);
            if (selection === yes) {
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
