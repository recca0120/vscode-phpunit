import { cp, mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { initTreeSitter } from '@vscode-phpunit/phpunit';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { type ExtensionContext, type TestItem, type TestRun, Uri } from 'vscode';
import { createExtensionContext } from '../fakes/extensionContext';
import { openWorkspace } from '../fakes/openWorkspace';
import { activateAndRun, stubs } from '../test-support/support';

const COPY_PEST_TIMEOUT = 120_000;

const idsOf = (report: TestRun['passed'] | TestRun['skipped']) =>
    vi
        .mocked(report)
        .mock.calls.map(([testItem]) => (testItem as TestItem).id)
        .sort();

describe.skipIf(stubs.pest.length === 0)('Pest ->only()', () => {
    describe.each(stubs.pest)('Pest $name ($pestVersion)', ({ root, name }) => {
        let tmp: string;
        let context: ExtensionContext;

        const writeFiles = async (files: Record<string, string>) => {
            for (const [file, content] of Object.entries(files)) {
                await mkdir(dirname(join(tmp, file)), { recursive: true });
                await writeFile(join(tmp, file), content);
            }
        };

        beforeAll(async () => {
            await initTreeSitter();
            tmp = Uri.file(
                await realpath(await mkdtemp(join(tmpdir(), 'vscode-phpunit-only-'))),
            ).fsPath;
            await cp(join(root, name, 'vendor'), join(tmp, 'vendor'), { recursive: true });
            await rm(join(tmp, 'vendor', 'pestphp', 'pest', '.temp', 'only.lock'), { force: true });
        }, COPY_PEST_TIMEOUT);

        afterAll(async () => {
            await rm(tmp, { recursive: true, force: true });
        }, COPY_PEST_TIMEOUT);

        beforeEach(async () => {
            await rm(join(tmp, 'tests'), { recursive: true, force: true });
            await writeFiles({
                'phpunit.xml': `<?xml version="1.0" encoding="UTF-8"?>
<phpunit bootstrap="vendor/autoload.php">
    <testsuites>
        <testsuite name="Probe">
            <directory suffix="Test.php">./tests</directory>
        </testsuite>
    </testsuites>
</phpunit>
`,
                'tests/AProbeTest.php': `<?php
test('a marked', fn () => expect(true)->toBeTrue())->only();
test('a plain', fn () => expect(true)->toBeTrue());
`,
                'tests/BProbeTest.php': `<?php
test('b plain', fn () => expect(true)->toBeTrue());
`,
            });
            context = createExtensionContext();
            await openWorkspace({
                root: tmp,
                settings: { php: 'php', phpunit: 'vendor/bin/pest' },
            });
        });

        afterEach(() => vi.clearAllMocks());

        it('reports the unmarked tests of every file as skipped', async () => {
            const extension = await activateAndRun(context);
            const [testRun] = extension.testRuns();

            expect(idsOf(testRun.passed)).toEqual(['tests/AProbeTest.php::a marked']);
            expect(idsOf(testRun.skipped)).toEqual([
                'tests/AProbeTest.php::a plain',
                'tests/BProbeTest.php::b plain',
            ]);
        });

        it('reports an unmarked test run on its own as skipped when its file marks another', async () => {
            const extension = await activateAndRun(context, {
                include: 'tests/AProbeTest.php::a plain',
            });
            const [testRun] = extension.testRuns();

            expect(idsOf(testRun.passed)).toEqual([]);
            expect(idsOf(testRun.skipped)).toEqual(['tests/AProbeTest.php::a plain']);
        });
    });
});
