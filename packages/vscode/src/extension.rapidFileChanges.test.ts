import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { initTreeSitter } from '@vscode-phpunit/phpunit';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { type ExtensionContext, Uri } from 'vscode';
import { createExtensionContext } from '../fakes/extensionContext';
import { fireFileEvent } from '../fakes/fileSystemWatchers';
import { openWorkspace } from '../fakes/openWorkspace';
import { activateExtension } from '../test-support/harness';
import { createTemporaryDirectory, temporaryFiles } from '../test-support/temporaryWorkspace';
import { allIds } from '../test-support/testItems';

const phpunitXml = (directory = 'tests') => `<?xml version="1.0" encoding="UTF-8"?>
<phpunit>
    <testsuites>
        <testsuite name="default">
            <directory>${directory}</directory>
        </testsuite>
    </testsuites>
</phpunit>
`;

const testCase = (name: string, ...methods: string[]) => `<?php

use PHPUnit\\Framework\\TestCase;

class ${name} extends TestCase
{
${methods.map((method) => `    public function test_${method}(): void { $this->assertTrue(true); }`).join('\n')}
}
`;

describe('test files that change again before they are parsed', () => {
    let tmp: string;
    let context: ExtensionContext;
    const { writeFiles, changeFile } = temporaryFiles(() => tmp);

    beforeAll(async () => initTreeSitter());

    beforeEach(async () => {
        tmp = await createTemporaryDirectory();
        context = createExtensionContext();
        await writeFiles({
            'phpunit.xml': phpunitXml(),
            'tests/ATest.php': testCase('ATest', 'one'),
            'tests/LastTest.php': testCase('LastTest', 'one'),
        });
        await openWorkspace({ root: tmp, settings: { php: 'php' } });
    });
    afterEach(async () => {
        vi.clearAllMocks();
        await rm(tmp, { recursive: true, force: true });
    });

    const givenListedTests = async () => {
        const extension = await activateExtension(context);
        await extension.resolve();
        const { items } = extension.controller;
        expect(allIds(items)).toEqual(['A', 'A::One', 'Last', 'Last::One']);

        const everyEventIsHandled = async () => {
            await changeFile('tests/LastTest.php', testCase('LastTest', 'handled'));
            await vi.waitFor(() => expect(allIds(items)).toContain('Last::Handled'));
        };

        return { extension, items, everyEventIsHandled };
    };

    it('lists the tests of the last change', async () => {
        const { items, everyEventIsHandled } = await givenListedTests();

        await changeFile('tests/ATest.php', testCase('ATest', 'two'));
        await changeFile('tests/ATest.php', testCase('ATest', 'two', 'three'));
        await changeFile('tests/ATest.php', testCase('ATest', 'four'));
        await everyEventIsHandled();

        expect(allIds(items)).toEqual(['A', 'A::Four', 'Last', 'Last::Handled']);
    });

    it('does not list a created file that is deleted while it is parsed', async () => {
        const { items, everyEventIsHandled } = await givenListedTests();
        await writeFiles({ 'tests/BTest.php': testCase('BTest', 'one') });

        fireFileEvent('create', join(tmp, 'tests/BTest.php'));
        fireFileEvent('delete', join(tmp, 'tests/BTest.php'));
        await everyEventIsHandled();

        expect(allIds(items)).toEqual(['A', 'A::One', 'Last', 'Last::Handled']);
    });

    it('lists a file that is opened again after it was deleted while it was parsed', async () => {
        const { extension, items, everyEventIsHandled } = await givenListedTests();
        const file = join(tmp, 'tests/ATest.php');

        fireFileEvent('change', file);
        fireFileEvent('delete', file);
        await everyEventIsHandled();
        expect(allIds(items)).toEqual(['Last', 'Last::Handled']);

        const { controller } = extension;
        await controller.resolveHandler?.(controller.createTestItem('a', 'a', Uri.file(file)));

        expect(allIds(items)).toEqual(['A', 'A::One', 'Last', 'Last::Handled']);
    });

    it('does not list a file outside the new testsuite when it is parsed during a refresh', async () => {
        const { extension, items } = await givenListedTests();
        await writeFiles({
            'phpunit.xml': phpunitXml('tests/Unit'),
            'tests/Unit/BTest.php': testCase('BTest', 'one'),
        });

        fireFileEvent('change', join(tmp, 'tests/ATest.php'));
        await extension.refresh();

        expect(allIds(items)).toEqual(['B', 'B::One']);
    });
});
