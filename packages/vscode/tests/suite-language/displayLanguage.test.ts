import * as assert from 'node:assert';
import * as vscode from 'vscode';
import { activateExtension, waitUntil } from '../helper';

const texts = {
    en: {
        reload: 'PHPUnit: Reload tests',
        saveBeforeTest: 'Save all open files before running tests.',
        dialog: [
            'Cannot find "vendor/bin/phpunit". Run "composer install", or check "phpunit.phpunit".',
            'Open Settings',
            'Show Output',
        ],
    },
    'zh-tw': {
        reload: 'PHPUnit: 重新載入測試',
        saveBeforeTest: '執行測試前先儲存所有開啟的檔案。',
        dialog: [
            '找不到「vendor/bin/phpunit」。請執行「composer install」，或檢查「phpunit.phpunit」。',
            '開啟設定',
            '顯示輸出',
        ],
    },
};

const language = process.env.DISPLAY_LANGUAGE as keyof typeof texts;

suite(`VS Code in ${language}`, () => {
    test('runs in that language', () => {
        assert.strictEqual(vscode.env.language, language);
    });

    test('shows the command names and setting descriptions', () => {
        const manifest = vscode.extensions.getExtension('recca0120.vscode-phpunit')?.packageJSON;
        const reload = manifest.contributes.commands.find(
            ({ command }: { command: string }) => command === 'phpunit.reload',
        );
        const settings = manifest.contributes.configuration.properties;

        assert.strictEqual(reload.title.value ?? reload.title, texts[language].reload);
        assert.strictEqual(
            settings['phpunit.saveBeforeTest'].description,
            texts[language].saveBeforeTest,
        );
    });

    test('says that PHPUnit was not found', async () => {
        const dialogs: unknown[][] = [];
        const { showErrorMessage } = vscode.window;
        Object.assign(vscode.window, {
            showErrorMessage: async (...args: unknown[]) => {
                dialogs.push(args);
            },
        });

        try {
            await activateExtension();
            await vscode.commands.executeCommand('phpunit.run-all');
            await waitUntil(() => dialogs.length > 0, 'the dialog is shown', 15_000);
        } finally {
            Object.assign(vscode.window, { showErrorMessage });
        }

        assert.deepStrictEqual(dialogs, [texts[language].dialog]);
    });
});
