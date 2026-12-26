import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { initTreeSitter } from '@vscode-phpunit/phpunit';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { type ExtensionContext, Uri } from 'vscode';
import { createExtensionContext } from '../fakes/extensionContext';
import { fireFileEvent } from '../fakes/fileSystemWatchers';
import { openWorkspace } from '../fakes/openWorkspace';
import { createTextDocument } from '../fakes/textDocument';
import {
    changeTextDocument,
    closeTextDocument,
    editTextDocument,
    openTextDocument,
} from '../fakes/vscodeEvents';
import { activateExtension } from '../test-support/harness';
import { allIds } from '../test-support/testItems';

const phpunitXml = `<?xml version="1.0" encoding="UTF-8"?>
<phpunit>
    <testsuites>
        <testsuite name="default">
            <directory>tests</directory>
        </testsuite>
    </testsuites>
</phpunit>
`;

const savedTest = `<?php

use PHPUnit\\Framework\\TestCase;

class ATest extends TestCase
{
    public function test_it_works(): void
    {
        $this->assertTrue(true);
    }
}
`;

const typedTest = `<?php

use PHPUnit\\Framework\\TestCase;

class ATest extends TestCase
{
    public function test_it_works(): void
    {
        $this->assertTrue(true);
    }

    public function test_typed(): void
    {
        $this->assertTrue(true);
    }
}
`;

describe('editing a test file', () => {
    let tmp: string;
    let context: ExtensionContext;

    beforeAll(async () => initTreeSitter());

    beforeEach(async () => {
        tmp = await realpath(await mkdtemp(join(tmpdir(), 'vscode-phpunit-')));
        context = createExtensionContext();
        for (const [file, content] of Object.entries({
            'phpunit.xml': phpunitXml,
            'tests/ATest.php': savedTest,
        })) {
            await mkdir(dirname(join(tmp, file)), { recursive: true });
            await writeFile(join(tmp, file), content);
        }
        await openWorkspace({ root: tmp, settings: { php: 'php' } });
    });
    afterEach(async () => {
        vi.useRealTimers();
        vi.clearAllMocks();
        await rm(tmp, { recursive: true, force: true });
    });

    it('lists a test method typed in the editor before the file is saved', async () => {
        const extension = await activateExtension(context);
        await extension.resolve();
        const { items } = extension.controller;
        expect(allIds(items)).toEqual(['A', 'A::It works']);

        await editTextDocument(join(tmp, 'tests/ATest.php'), typedTest);

        await vi.waitFor(() => expect(allIds(items)).toEqual(['A', 'A::It works', 'A::Typed']));
    });

    it('keeps what was typed after a save that is noticed late', async () => {
        const extension = await activateExtension(context);
        await extension.resolve();
        const { items } = extension.controller;
        await editTextDocument(join(tmp, 'tests/ATest.php'), typedTest);
        await vi.waitFor(() => expect(allIds(items)).toEqual(['A', 'A::It works', 'A::Typed']));

        fireFileEvent('change', join(tmp, 'tests/ATest.php'));
        await writeFile(join(tmp, 'tests/BTest.php'), savedTest.replace('ATest', 'BTest'));
        fireFileEvent('create', join(tmp, 'tests/BTest.php'));
        await vi.waitFor(() => expect(allIds(items)).toContain('B::It works'));

        expect(allIds(items)).toEqual(['A', 'A::It works', 'A::Typed', 'B', 'B::It works']);
    });

    it('parses the editor text only once typing pauses', async () => {
        const extension = await activateExtension(context);
        await extension.resolve();
        const { items } = extension.controller;
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

        await editTextDocument(join(tmp, 'tests/ATest.php'), typedTest);
        await vi.advanceTimersByTimeAsync(299);
        expect(allIds(items)).toEqual(['A', 'A::It works']);

        await vi.advanceTimersByTimeAsync(1);
        await vi.waitFor(() => expect(allIds(items)).toEqual(['A', 'A::It works', 'A::Typed']));
    });

    const givenPausedTyping = async () => {
        const { controller, resolve } = await activateExtension(context);
        await resolve();
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

        const everyParseIsDone = async () => {
            await vi.advanceTimersByTimeAsync(300);
            const file = join(tmp, 'tests/BTest.php');
            await writeFile(file, savedTest.replace('ATest', 'BTest'));
            await controller.resolveHandler?.(controller.createTestItem('b', 'b', Uri.file(file)));
        };

        return { items: controller.items, everyParseIsDone };
    };

    it('leaves no typing timer behind when the extension stops', async () => {
        await givenPausedTyping();
        await editTextDocument(join(tmp, 'tests/ATest.php'), typedTest);
        expect(vi.getTimerCount()).toBe(1);

        for (const subscription of context.subscriptions) {
            subscription.dispose();
        }

        expect(vi.getTimerCount()).toBe(0);
    });

    it('does not parse a document again when its text did not change', async () => {
        const { items, everyParseIsDone } = await givenPausedTyping();
        const file = join(tmp, 'tests/ATest.php');
        await writeFile(file, typedTest);

        await changeTextDocument(createTextDocument(typedTest, Uri.file(file)));
        await everyParseIsDone();

        expect(allIds(items)).toEqual(['A', 'A::It works', 'B', 'B::It works']);
    });

    it('lists the saved tests again when the file is closed without saving', async () => {
        const { items, everyParseIsDone } = await givenPausedTyping();
        const file = join(tmp, 'tests/ATest.php');
        const document = createTextDocument(savedTest, Uri.file(file));
        await openTextDocument(document);
        await editTextDocument(file, typedTest);
        await vi.advanceTimersByTimeAsync(300);
        await vi.waitFor(() => expect(allIds(items)).toContain('A::Typed'));

        await editTextDocument(file, typedTest.replace('test_typed', 'test_typed_later'));
        await closeTextDocument(document);
        await everyParseIsDone();

        expect(allIds(items)).toEqual(['A', 'A::It works', 'B', 'B::It works']);
    });

    it('lists the saved tests again when the file is closed after typing paused', async () => {
        const { items, everyParseIsDone } = await givenPausedTyping();
        const file = join(tmp, 'tests/ATest.php');
        const document = createTextDocument(savedTest, Uri.file(file));
        await openTextDocument(document);
        await editTextDocument(file, typedTest);
        await vi.advanceTimersByTimeAsync(300);
        await vi.waitFor(() => expect(allIds(items)).toContain('A::Typed'));

        await closeTextDocument(document);
        await everyParseIsDone();

        expect(allIds(items)).toEqual(['A', 'A::It works', 'B', 'B::It works']);
    });

    it('lists the unsaved tests of a file that was open before the extension started', async () => {
        const file = join(tmp, 'tests/ATest.php');
        await editTextDocument(file, typedTest);

        const { controller, resolve } = await activateExtension(context);
        await resolve();

        expect(allIds(controller.items)).toEqual(['A', 'A::It works', 'A::Typed']);
    });

    it('does not list a deleted file again when its last typed text arrives late', async () => {
        const { items, everyParseIsDone } = await givenPausedTyping();
        const file = join(tmp, 'tests/ATest.php');

        await editTextDocument(file, typedTest);
        await rm(file);
        fireFileEvent('delete', file);
        await everyParseIsDone();

        expect(allIds(items)).toEqual(['B', 'B::It works']);
    });
});
