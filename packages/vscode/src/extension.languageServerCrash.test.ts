import { spawn } from 'node:child_process';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { initTreeSitter } from '@vscode-phpunit/phpunit';
import { phpUnitProject } from '@vscode-phpunit/phpunit/testing';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { type ExtensionContext, TestRunProfileKind, Uri, window, workspace } from 'vscode';
import { startOneDebugSessionPerFolder, stoppedDebugSessions } from '../fakes/debugSessions';
import { createExtensionContext } from '../fakes/extensionContext';
import { crashServer, refuseMessages, serverIsRunning } from '../fakes/languageClient';
import { openWorkspace } from '../fakes/openWorkspace';
import { editTextDocument } from '../fakes/vscodeEvents';
import { activateExtension } from '../test-support/harness';
import { createTemporaryDirectory, temporaryFiles } from '../test-support/temporaryWorkspace';
import { allIds, findItem } from '../test-support/testItems';

const phpunitXml = `<?xml version="1.0" encoding="UTF-8"?>
<phpunit>
    <testsuites>
        <testsuite name="default">
            <directory>tests</directory>
        </testsuite>
    </testsuites>
</phpunit>
`;

const testCase = (method: string, className = 'ATest') => `<?php

use PHPUnit\\Framework\\TestCase;

class ${className} extends TestCase
{
    public function test_${method}(): void
    {
        $this->assertTrue(true);
    }
}
`;

describe('a language server that crashes', () => {
    let tmp: string;
    let context: ExtensionContext;
    const { writeFiles, changeFile } = temporaryFiles(() => tmp);

    beforeAll(async () => initTreeSitter());

    beforeEach(async () => {
        tmp = await createTemporaryDirectory();
        context = createExtensionContext();
        await writeFiles({ 'phpunit.xml': phpunitXml, 'tests/ATest.php': testCase('one') });
        await openWorkspace({ root: tmp, settings: { php: 'php' } });
    });
    afterEach(async () => {
        for (const subscription of context.subscriptions) {
            subscription.dispose();
        }
        await rm(tmp, { recursive: true, force: true });
    });

    const givenListedTests = async () => {
        const extension = await activateExtension(context);
        await extension.resolve();
        const { items } = extension.controller;
        expect(allIds(items)).toEqual(['A', 'A::One']);

        return { extension, items };
    };

    const watchers = () =>
        (workspace as unknown as { createdWatchers: { disposed: boolean }[] }).createdWatchers;

    const crashTooOften = async () => {
        for (let crash = 0; crash < 5; crash++) {
            await vi.waitFor(() => expect(serverIsRunning()).toBe(true));
            await crashServer();
        }
    };

    it('keeps listing the tests of changed files', async () => {
        const { items } = await givenListedTests();
        const before = watchers().length;

        await crashServer();
        await vi.waitFor(() => expect(watchers().length).toBeGreaterThan(before));
        await changeFile('tests/ATest.php', testCase('two'));

        await vi.waitFor(() => expect(allIds(items)).toEqual(['A', 'A::Two']));
    });

    it('starts again when messages could not be sent before it was gone', async () => {
        const { items } = await givenListedTests();
        const before = watchers().length;

        await refuseMessages(4);
        await crashServer();
        await vi.waitFor(() => expect(watchers().length).toBeGreaterThan(before));
        await changeFile('tests/ATest.php', testCase('two'));

        await vi.waitFor(() => expect(allIds(items)).toEqual(['A', 'A::Two']));
    });

    it('keeps listing the unsaved tests of an open file', async () => {
        const { items } = await givenListedTests();
        await editTextDocument(join(tmp, 'tests/ATest.php'), testCase('typed'));
        await vi.waitFor(() => expect(allIds(items)).toEqual(['A', 'A::Typed']));
        const before = watchers().length;

        await crashServer();
        await vi.waitFor(() => expect(watchers().length).toBeGreaterThan(before));

        expect(allIds(items)).toEqual(['A', 'A::Typed']);
    });

    it('leaves no folder busy after it crashed too often', async () => {
        await writeFiles({ 'other/phpunit.xml': phpunitXml });
        await openWorkspace({ root: tmp }, { root: join(tmp, 'other') });
        const { controller, refresh } = await activateExtension(context);
        const folder = findItem(controller.items, `folder:${Uri.file(tmp).toString()}`);
        const findFiles = vi.mocked(workspace.findFiles);
        const search = findFiles.getMockImplementation() as typeof workspace.findFiles;
        findFiles.mockImplementation(() => new Promise(() => {}));
        const refreshed = refresh()?.catch(() => {});
        await vi.waitFor(() => expect(folder?.busy).toBe(true));

        await crashTooOften();
        await refreshed;
        findFiles.mockImplementation(search);

        expect(folder?.busy).toBe(false);
    });

    it('starts again on refresh after it crashed too often', async () => {
        const { extension, items } = await givenListedTests();
        await crashTooOften();
        await writeFiles({ 'tests/BTest.php': testCase('two', 'BTest') });

        await extension.refresh();

        expect(allIds(items)).toEqual(['A', 'A::One', 'B', 'B::Two']);
    });

    const runWhileServerCrashes = async (kind = TestRunProfileKind.Run) => {
        await openWorkspace({
            root: phpUnitProject(''),
            settings: { php: 'php', phpunit: 'vendor/bin/phpunit' },
        });
        const extension = await activateExtension(context);
        await extension.resolve();
        const tests = findItem(extension.controller.items, 'Calculator (Tests\\Calculator)');
        const start = vi.mocked(spawn).getMockImplementation() as typeof spawn;
        vi.mocked(spawn).mockClear();
        vi.mocked(spawn).mockImplementationOnce(((...args: Parameters<typeof spawn>) => {
            crashServer();
            return start(...args);
        }) as typeof spawn);

        await extension.run([tests], { kind });
        await vi.waitFor(() => expect(serverIsRunning()).toBe(true));

        return { run: extension.testRuns()[0], testIds: tests && allIds(tests.children) };
    };

    it('ends the run and skips the tests that have no result yet', async () => {
        const { run, testIds } = await runWhileServerCrashes();

        expect(vi.mocked(run.skipped).mock.calls.map(([{ id }]) => id)).toEqual(testIds);
        expect(run.passed).not.toHaveBeenCalled();
        expect(run.end).toHaveBeenCalledTimes(1);
        expect(spawn).toHaveBeenCalledTimes(1);
        expect(window.showErrorMessage).toHaveBeenCalledWith(
            'PHPUnit: The language server stopped during the run. Tests without a result are shown as skipped.',
        );
    });

    it('stops the debug session when it crashes while a test is debugged', async () => {
        const sessions = startOneDebugSessionPerFolder();

        const { run, testIds } = await runWhileServerCrashes(TestRunProfileKind.Debug);

        expect(vi.mocked(run.skipped).mock.calls.map(([{ id }]) => id)).toEqual(testIds);
        expect(run.end).toHaveBeenCalledTimes(1);
        expect(sessions).toHaveLength(1);
        expect(stoppedDebugSessions()).toEqual(sessions);
    });
});
