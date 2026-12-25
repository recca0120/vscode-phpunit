import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initTreeSitter } from '@vscode-phpunit/phpunit';
import { afterEach, beforeAll, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { commands, type ExtensionContext, Uri, window } from 'vscode';
import { useDisplayLanguage } from '../fakes/displayLanguage';
import { createExtensionContext } from '../fakes/extensionContext';
import { openWorkspace } from '../fakes/openWorkspace';
import { activateAndRun, stubs } from '../test-support/support';

const phpunitXml = `<?xml version="1.0" encoding="UTF-8"?>
<phpunit>
    <testsuites>
        <testsuite name="default">
            <directory>tests</directory>
        </testsuite>
    </testsuites>
</phpunit>
`;

const failingTest = `<?php

use PHPUnit\\Framework\\TestCase;

class FailingTest extends TestCase
{
    public function test_fails(): void
    {
        $this->assertSame(1, 2);
    }
}
`;

const buttons = ['Open Settings', 'Show Output'];

describe.each(stubs.phpUnit)('PHPUnit $name ($phpUnitVersion)', ({ root, binary }) => {
    let tmp: string;
    let context: ExtensionContext;

    beforeAll(async () => initTreeSitter());

    beforeEach(async () => {
        tmp = Uri.file(await realpath(await mkdtemp(join(tmpdir(), 'vscode-phpunit-')))).fsPath;
        context = createExtensionContext();
        await mkdir(join(tmp, 'tests'), { recursive: true });
        await writeFile(join(tmp, 'phpunit.xml'), phpunitXml);
        await writeFile(join(tmp, 'tests/FailingTest.php'), failingTest);
    });
    afterEach(async () => {
        vi.clearAllMocks();
        await rm(tmp, { recursive: true, force: true });
    });

    const open = (settings: Record<string, unknown>) =>
        openWorkspace({
            root: tmp,
            settings: { php: 'php', phpunit: join(root, binary), ...settings },
        });

    const openWithCommandPrinting = async (output: string) => {
        await writeFile(
            join(tmp, 'docker.php'),
            `<?php fwrite(STDERR, ${JSON.stringify(output).replace(/\$/g, '\\$')}); exit(1);`,
        );
        await open({ command: `php docker.php \${phpunitargs}` });
    };

    describe('tests that could not start', () => {
        it('says that PHP was not found', async () => {
            await open({ php: 'php-is-not-here' });

            await activateAndRun(context);

            expect(window.showErrorMessage).toHaveBeenCalledExactlyOnceWith(
                'Cannot find "php-is-not-here". Check "phpunit.php" or "phpunit.command".',
                ...buttons,
            );
        });

        it('says that PHPUnit was not found', async () => {
            await open({ phpunit: 'vendor/bin/phpunit' });

            await activateAndRun(context);

            expect(window.showErrorMessage).toHaveBeenCalledExactlyOnceWith(
                expect.stringMatching(
                    /^Cannot find ".*phpunit"\. Run "composer install", or check "phpunit\.phpunit"\.$/,
                ),
                ...buttons,
            );
        });

        it('says that the container is not running', async () => {
            await openWithCommandPrinting('service "app" is not running\n');

            await activateAndRun(context);

            expect(window.showErrorMessage).toHaveBeenCalledExactlyOnceWith(
                'The container "app" is not running. Start it and run the tests again, or check "phpunit.command".',
                ...buttons,
            );
        });

        it('says that Docker is not running', async () => {
            await openWithCommandPrinting(
                'failed to connect to the docker API at unix:///var/run/docker.sock; check if the path is correct and if the daemon is running: dial unix /var/run/docker.sock: connect: no such file or directory\n',
            );

            await activateAndRun(context);

            expect(window.showErrorMessage).toHaveBeenCalledExactlyOnceWith(
                'Cannot connect to Docker at "unix:///var/run/docker.sock". Start Docker and run the tests again.',
                ...buttons,
            );
        });

        it('says that a mapped path does not exist where PHPUnit runs', async () => {
            await open({ paths: { [tmp]: '/not-mounted' } });

            await activateAndRun(context, { include: 'Failing' });

            expect(window.showErrorMessage).toHaveBeenCalledExactlyOnceWith(
                '"/not-mounted/tests/FailingTest.php" does not exist where PHPUnit runs. Check "phpunit.paths" or "phpunit.args".',
                ...buttons,
            );
        });

        it('shows the original error when the cause is not known', async () => {
            await openWithCommandPrinting('something else went wrong');

            await activateAndRun(context);

            expect(window.showErrorMessage).toHaveBeenCalledExactlyOnceWith(
                'something else went wrong',
            );
        });

        it('shows nothing when a test ran and failed', async () => {
            await open({});

            await activateAndRun(context);

            expect(window.showErrorMessage).not.toHaveBeenCalled();
        });

        it.each([
            ['phpunit.php', 'sh: php: command not found\n'],
            ['phpunit.phpunit', 'Could not open input file: vendor/bin/phpunit\n'],
            ['phpunit.command', 'service "app" is not running\n'],
            [
                'phpunit.command',
                'Cannot connect to the Docker daemon at tcp://127.0.0.1:1. Is the docker daemon running?\n',
            ],
            ['phpunit.paths', 'Test file "/app/tests/FailingTest.php" not found\n'],
        ])('opens %s with Open Settings after %j', async (setting, output) => {
            (window.showErrorMessage as Mock).mockResolvedValue('Open Settings');
            const executeCommand = vi.spyOn(commands, 'executeCommand');
            await openWithCommandPrinting(output);

            await activateAndRun(context);

            await vi.waitFor(() =>
                expect(executeCommand).toHaveBeenCalledWith(
                    'workbench.action.openSettings',
                    setting,
                ),
            );
        });

        it('shows the command and its output with Show Output', async () => {
            (window.showErrorMessage as Mock).mockResolvedValue('Show Output');
            await openWithCommandPrinting('service "app" is not running\n');

            const { outputChannel } = await activateAndRun(context);

            await vi.waitFor(() => expect(outputChannel.show).toHaveBeenCalled());
        });

        it('speaks Traditional Chinese when VS Code does', async () => {
            await useDisplayLanguage('zh-tw');
            (window.showErrorMessage as Mock).mockResolvedValue('顯示輸出');
            await openWithCommandPrinting('service "app" is not running\n');

            const { outputChannel } = await activateAndRun(context);

            expect(window.showErrorMessage).toHaveBeenCalledExactlyOnceWith(
                '容器「app」沒有在執行。請啟動容器後再執行一次測試，或檢查「phpunit.command」。',
                '開啟設定',
                '顯示輸出',
            );
            await vi.waitFor(() => expect(outputChannel.show).toHaveBeenCalled());
        });
    });
});
