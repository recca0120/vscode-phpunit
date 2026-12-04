import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { initTreeSitter } from '@vscode-phpunit/phpunit';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExtensionContext } from 'vscode';
import { createExtensionContext } from '../fakes/extensionContext';
import { invalidatedResults } from '../fakes/invalidatedResults';
import { openWorkspace } from '../fakes/openWorkspace';
import { activateExtension } from '../test-support/harness';
import { createTemporaryDirectory, temporaryFiles } from '../test-support/temporaryWorkspace';
import { allIds, filesOf } from '../test-support/testItems';

const testsuite = (directory: string) => `<?xml version="1.0" encoding="UTF-8"?>
<phpunit>
    <testsuites>
        <testsuite name="default">
            <directory>${directory}</directory>
        </testsuite>
    </testsuites>
</phpunit>
`;

const testCase = (name: string) => `<?php

use PHPUnit\\Framework\\TestCase;

class ${name} extends TestCase
{
    public function test_it_works(): void
    {
        $this->assertTrue(true);
    }
}
`;

const testCaseWithSecond = (name: string) => `<?php

use PHPUnit\\Framework\\TestCase;

class ${name} extends TestCase
{
    public function test_it_works(): void
    {
        $this->assertTrue(true);
    }

    public function test_second(): void
    {
        $this->assertTrue(true);
    }
}
`;

let tmp: string;
let context: ExtensionContext;
const { writeFiles, createFile, changeFile, deleteFile } = temporaryFiles(() => tmp);

beforeAll(async () => initTreeSitter());

beforeEach(async () => {
    tmp = await createTemporaryDirectory();
    context = createExtensionContext();
});
afterEach(async () => {
    vi.clearAllMocks();
    await rm(tmp, { recursive: true, force: true });
});

describe('creating and deleting test files', () => {
    it('adds the tests of a created test file', async () => {
        await writeFiles({
            'phpunit.xml': testsuite('tests'),
            'tests/ATest.php': testCase('ATest'),
        });
        await openWorkspace({ root: tmp, settings: { php: 'php' } });
        const extension = await activateExtension(context);
        await extension.resolve();
        const { items } = extension.controller;

        await createFile('tests/BTest.php', testCase('BTest'));

        await vi.waitFor(() =>
            expect(filesOf(items)).toEqual([
                join(tmp, 'tests/ATest.php'),
                join(tmp, 'tests/BTest.php'),
            ]),
        );
    });

    it('removes the tests of a deleted test file', async () => {
        await writeFiles({
            'phpunit.xml': testsuite('tests'),
            'tests/ATest.php': testCase('ATest'),
            'tests/BTest.php': testCase('BTest'),
        });
        await openWorkspace({ root: tmp, settings: { php: 'php' } });
        const extension = await activateExtension(context);
        await extension.resolve();
        const { items } = extension.controller;

        await deleteFile('tests/BTest.php');

        await vi.waitFor(() => expect(filesOf(items)).toEqual([join(tmp, 'tests/ATest.php')]));
    });

    it('marks the results of a changed test file as outdated', async () => {
        await writeFiles({
            'phpunit.xml': testsuite('tests'),
            'tests/ATest.php': testCase('ATest'),
            'tests/BTest.php': testCase('BTest'),
        });
        await openWorkspace({ root: tmp, settings: { php: 'php' } });
        const extension = await activateExtension(context);
        await extension.resolve();
        const { controller } = extension;
        invalidatedResults(controller).length = 0;

        await changeFile('tests/ATest.php', testCaseWithSecond('ATest'));

        await vi.waitFor(() =>
            expect([...invalidatedResults(controller)].sort()).toEqual([
                'A',
                'A::It works',
                'A::Second',
            ]),
        );
    });

    it('re-parses a listed test file that is reported as created', async () => {
        await writeFiles({
            'phpunit.xml': testsuite('tests'),
            'tests/ATest.php': testCase('ATest'),
        });
        await openWorkspace({ root: tmp, settings: { php: 'php' } });
        const extension = await activateExtension(context);
        await extension.resolve();
        const { items } = extension.controller;
        expect(allIds(items)).toEqual(['A', 'A::It works']);

        await createFile('tests/ATest.php', testCaseWithSecond('ATest'));

        await vi.waitFor(() => expect(allIds(items)).toEqual(['A', 'A::It works', 'A::Second']));
    });
});
