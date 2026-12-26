import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initTreeSitter, type TestDefinition } from '@vscode-phpunit/phpunit';
import { detectPhpUnitStubs } from '@vscode-phpunit/phpunit/testing';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CancellationTokenSource } from 'vscode-languageserver';
import { URI } from 'vscode-uri';
import { startEditor } from '../test-support/startEditor';
import type { RunEvent } from './protocol';

const [phpUnit] = detectPhpUnitStubs();

const phpunitXml = (directory: string) => `<?xml version="1.0" encoding="UTF-8"?>
<phpunit>
    <testsuites>
        <testsuite name="default">
            <directory>${directory}</directory>
        </testsuite>
    </testsuites>
</phpunit>
`;

const testCase = (className: string) => `<?php

class ${className} extends \\PHPUnit\\Framework\\TestCase
{
    public function test_passes(): void
    {
        $this->assertTrue(true);
    }

    public function test_fails(): void
    {
        $this->assertTrue(false);
    }
}
`;

const cloverWriter = `<?php
file_put_contents($argv[array_search('--coverage-clover', $argv) + 1], <<<XML
<coverage generated="1">
  <project timestamp="1">
    <file name="/app/Foo.php">
      <line num="3" type="stmt" count="2"/>
      <metrics statements="5" coveredstatements="3"/>
    </file>
  </project>
</coverage>
XML);
`;

describe('running the tests of a project', () => {
    let root: string;
    let folder: string;
    let editor: Awaited<ReturnType<typeof startEditor>>;
    let events: RunEvent[];

    const uriOf = (file: string) => URI.file(join(root, file)).toString();
    const definitionsOf = (...ids: string[]) =>
        ids.map((id) => editor.definitions.get(id) as TestDefinition);
    const idsOf = (event: `${RunEvent['event']}`) =>
        events.flatMap((reported) =>
            reported.event === event ? [(reported.result as { id: string }).id] : [],
        );

    beforeAll(async () => initTreeSitter());

    beforeEach(async () => {
        root = await realpath(await mkdtemp(join(tmpdir(), 'phpunit-language-server-')));
        folder = URI.file(root).toString();
        await mkdir(join(root, 'tests'));
        await mkdir(join(root, 'other'));
        await writeFile(join(root, 'phpunit.xml'), phpunitXml('tests'));
        await writeFile(join(root, 'tests/ATest.php'), testCase('ATest'));
        await writeFile(join(root, 'tests/BTest.php'), testCase('BTest'));
        await writeFile(join(root, 'other/CTest.php'), testCase('CTest'));

        events = [];
        editor = await startEditor([folder]);
        editor.onRunEvent = (event) => events.push(event);
        editor.settings = {
            'phpunit.php': 'php',
            'phpunit.phpunit': phpUnit && join(phpUnit.root, phpUnit.binary),
        };
        await editor.list(folder, ['tests/ATest.php', 'tests/BTest.php'].map(uriOf));
    });
    afterEach(async () => {
        editor.close();
        await rm(root, { recursive: true, force: true });
    });

    it.skipIf(!phpUnit)('reports the results of the chosen tests', async () => {
        await editor.runWith({ folder, tests: definitionsOf('A::Passes', 'B::Fails') });

        expect(idsOf('testFinished')).toEqual(['A::Passes']);
        expect(idsOf('testFailed')).toEqual(['B::Fails']);
    });

    it.skipIf(!phpUnit)('starts no further test once the run is cancelled', async () => {
        const cancellation = new CancellationTokenSource();
        editor.onRunEvent = (event) => {
            events.push(event);
            cancellation.cancel();
        };

        await editor
            .runWith({ folder, tests: definitionsOf('A', 'B') }, cancellation.token)
            .catch(() => {});

        expect(events.filter(({ event }) => event === 'run')).toHaveLength(1);
        expect(idsOf('testStarted').filter((id) => id.startsWith('B::'))).toEqual([]);
    });

    it('answers a run with the coverage PHPUnit wrote', async () => {
        await writeFile(join(root, 'phpunit.php'), cloverWriter);
        editor.settings['phpunit.phpunit'] = 'phpunit.php';

        const { coverage } = await editor.runWith({ folder, mode: 'coverage' });

        expect(coverage).toEqual([
            expect.objectContaining({ filePath: '/app/Foo.php', covered: 3, total: 5 }),
        ]);
    });

    it('debugs on the port it gave the editor', async () => {
        await writeFile(join(root, 'phpunit.php'), '<?php');
        editor.settings['phpunit.phpunit'] = 'phpunit.php';

        const { port } = await editor.debugPort(folder);
        await editor.runWith({ folder, mode: 'debug', launch: { port } });

        expect(port).toBeGreaterThan(0);
        expect(events).toContainEqual({
            event: 'run',
            result: expect.stringContaining(`-dxdebug.client_port=${port}`),
        });
    });

    it('lists the tests of the new directory once phpunit.xml changed', async () => {
        editor.findFiles = async () => [uriOf('other/CTest.php')];
        await writeFile(join(root, 'phpunit.xml'), phpunitXml('other'));

        await editor.saveFile(uriOf('phpunit.xml'));

        await vi.waitFor(
            () =>
                expect(editor.testsOf(folder)).toMatchObject({
                    [uriOf('other/CTest.php')]: ['test_passes', 'test_fails'],
                }),
            { timeout: 4000 },
        );
    });
});
