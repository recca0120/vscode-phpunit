import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { initTreeSitter } from '@vscode-phpunit/phpunit';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExtensionContext, TestItem, TestRun } from 'vscode';
import { createExtensionContext } from '../../../fakes/extensionContext';
import { openWorkspace } from '../../../fakes/openWorkspace';
import { activateAndRun, stubs } from '../support';

const idsOf = (report: TestRun['passed'] | TestRun['skipped']) =>
    vi
        .mocked(report)
        .mock.calls.map(([testItem]) => (testItem as TestItem).id)
        .sort();

describe.skipIf(stubs.pest.length === 0)('Pest ->only()', () => {
    describe.each(stubs.pest)('Pest $name ($pestVersion)', ({ root, name, binary }) => {
        let tmp: string;
        let context: ExtensionContext;

        const writeFiles = async (files: Record<string, string>) => {
            for (const [file, content] of Object.entries(files)) {
                await mkdir(dirname(join(tmp, file)), { recursive: true });
                await writeFile(join(tmp, file), content);
            }
        };

        beforeAll(async () => initTreeSitter());

        beforeEach(async () => {
            tmp = await mkdtemp(join(root, '.only-'));
            await writeFiles({
                'phpunit.xml': `<?xml version="1.0" encoding="UTF-8"?>
<phpunit bootstrap="../${name}/vendor/autoload.php">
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
                settings: {
                    php: 'php',
                    phpunit: join(root, binary),
                    args: [
                        '-c',
                        join(tmp, 'phpunit.xml'),
                        `--test-directory=../${basename(tmp)}/tests`,
                    ],
                },
            });
        });

        afterEach(async () => {
            vi.clearAllMocks();
            await rm(tmp, { recursive: true, force: true });
        });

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
