import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { initTreeSitter } from '@vscode-phpunit/phpunit';
import { afterEach, beforeAll, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import type { ExtensionContext, TestItem } from 'vscode';
import { createExtensionContext } from '../fakes/extensionContext';
import { openWorkspace } from '../fakes/openWorkspace';
import { activateExtension } from '../test-support/harness';
import { stubs } from '../test-support/support';
import { createTemporaryDirectory, temporaryFiles } from '../test-support/temporaryWorkspace';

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
const { writeFiles, createFile, changeFile } = temporaryFiles(() => tmp);

beforeAll(async () => initTreeSitter());

beforeEach(async () => {
    tmp = await createTemporaryDirectory();
    context = createExtensionContext();
});
afterEach(async () => {
    vi.clearAllMocks();
    await rm(tmp, { recursive: true, force: true });
});

describe('continuous runs', () => {
    const [phpUnitStub] = stubs.phpUnit;
    const phpunit = join(phpUnitStub.root, phpUnitStub.binary);

    it('reruns when a test file is created during a continuous run of everything', async () => {
        await writeFiles({
            'phpunit.xml': testsuite('tests'),
            'tests/ATest.php': testCase('ATest'),
        });
        await openWorkspace({ root: tmp, settings: { php: 'php', phpunit } });
        const extension = await activateExtension(context);
        await extension.resolve();
        await extension.run(undefined, { continuous: true });

        await createFile('tests/BTest.php', testCase('BTest'));

        await vi.waitFor(
            () => {
                expect(extension.testRuns()).toHaveLength(1);
                expect(extension.testRuns()[0].end).toHaveBeenCalled();
            },
            { timeout: 10_000 },
        );
    });

    it('marks the tests of a file created during a continuous run of everything', async () => {
        await writeFiles({
            'phpunit.xml': testsuite('tests'),
            'tests/ATest.php': testCase('ATest'),
        });
        await openWorkspace({ root: tmp, settings: { php: 'php', phpunit } });
        const extension = await activateExtension(context);
        await extension.resolve();
        await extension.run(undefined, { continuous: true });

        await createFile('tests/BTest.php', testCase('BTest'));

        await vi.waitFor(
            () => {
                const [testRun] = extension.testRuns();
                expect(testRun.end).toHaveBeenCalled();
                const passed = (testRun.passed as Mock).mock.calls.map(
                    ([item]) => (item as TestItem).id,
                );
                expect(passed).toEqual(expect.arrayContaining(['A::It works', 'B::It works']));
            },
            { timeout: 10_000 },
        );
    });

    it('marks a method added to a test file during a continuous run of everything', async () => {
        await writeFiles({
            'phpunit.xml': testsuite('tests'),
            'tests/ATest.php': testCase('ATest'),
        });
        await openWorkspace({ root: tmp, settings: { php: 'php', phpunit } });
        const extension = await activateExtension(context);
        await extension.resolve();
        await extension.run(undefined, { continuous: true });

        await changeFile('tests/ATest.php', testCaseWithSecond('ATest'));

        await vi.waitFor(
            () => {
                const [testRun] = extension.testRuns();
                expect(testRun.end).toHaveBeenCalled();
                const passed = (testRun.passed as Mock).mock.calls.map(
                    ([item]) => (item as TestItem).id,
                );
                expect(passed).toEqual(expect.arrayContaining(['A::It works', 'A::Second']));
            },
            { timeout: 10_000 },
        );
    });
});
