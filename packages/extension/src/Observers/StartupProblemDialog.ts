import type { StartupProblem } from '@vscode-phpunit/phpunit';
import { commands, l10n, type OutputChannel, window } from 'vscode';

export class StartupProblemDialog {
    constructor(
        private problem: StartupProblem,
        private outputChannel?: OutputChannel,
    ) {}

    async show(): Promise<void> {
        const openSettings = l10n.t('Open Settings');
        const showOutput = l10n.t('Show Output');
        const selection = await window.showErrorMessage(this.message(), openSettings, showOutput);

        if (selection === openSettings) {
            await commands.executeCommand('workbench.action.openSettings', this.setting());
            return;
        }

        if (selection === showOutput) {
            this.outputChannel?.show();
        }
    }

    private message(): string {
        const { kind, subject } = this.problem;
        switch (kind) {
            case 'commandNotFound':
                return l10n.t(
                    'Cannot find "{0}". Check "phpunit.php" or "phpunit.command".',
                    subject,
                );
            case 'testRunnerNotFound':
                return l10n.t(
                    'Cannot find "{0}". Run "composer install", or check "phpunit.phpunit".',
                    subject,
                );
            case 'dockerNotRunning':
                return l10n.t(
                    'Cannot connect to Docker at "{0}". Start Docker and run the tests again.',
                    subject,
                );
            case 'containerNotRunning':
                return l10n.t(
                    'The container "{0}" is not running. Start it and run the tests again, or check "phpunit.command".',
                    subject,
                );
            case 'pathNotFound':
                return l10n.t(
                    '"{0}" does not exist where PHPUnit runs. Check "phpunit.paths" or "phpunit.args".',
                    subject,
                );
        }
    }

    private setting(): string {
        switch (this.problem.kind) {
            case 'commandNotFound':
                return 'phpunit.php';
            case 'testRunnerNotFound':
                return 'phpunit.phpunit';
            case 'dockerNotRunning':
            case 'containerNotRunning':
                return 'phpunit.command';
            case 'pathNotFound':
                return 'phpunit.paths';
        }
    }
}
