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
import { allIds } from '../test-support/testItems';

const suffixedTestsuite = `<?xml version="1.0" encoding="UTF-8"?>
<phpunit>
    <testsuites>
        <testsuite name="default">
            <directory suffix="Test.php">tests</directory>
        </testsuite>
    </testsuites>
</phpunit>
`;

const greetingTest = `<?php

require_once __DIR__.'/Concerns/Greets.php';

use PHPUnit\\Framework\\TestCase;

class GreetingTest extends TestCase
{
    use Greets;
}
`;

const greetsTrait = (...methods: string[]) => `<?php

trait Greets
{
${methods
    .map(
        (method) => `    public function ${method}(): void
    {
        $this->assertTrue(true);
    }
`,
    )
    .join('\n')}}
`;

let tmp: string;
let context: ExtensionContext;
const { writeFiles, changeFile } = temporaryFiles(() => tmp);

beforeAll(async () => initTreeSitter());

beforeEach(async () => {
    tmp = await createTemporaryDirectory();
    context = createExtensionContext();
});
afterEach(async () => {
    vi.clearAllMocks();
    await rm(tmp, { recursive: true, force: true });
});

describe.each(stubs.phpUnit)(
    'a testsuite directory with a suffix on PHPUnit $name',
    ({ root, binary }) => {
        it('updates and runs the tests a class takes from a trait file without the suffix', async () => {
            await writeFiles({
                'phpunit.xml': suffixedTestsuite,
                'tests/GreetingTest.php': greetingTest,
                'tests/Concerns/Greets.php': greetsTrait('test_greets'),
            });
            await openWorkspace({
                root: tmp,
                settings: { php: 'php', phpunit: join(root, binary) },
            });
            const extension = await activateExtension(context);
            await extension.resolve();
            const { items } = extension.controller;
            expect(allIds(items)).toEqual(['Greeting', 'Greeting::Greets']);

            await changeFile('tests/Concerns/Greets.php', greetsTrait('test_greets', 'test_waves'));
            await vi.waitFor(() =>
                expect(allIds(items)).toEqual(['Greeting', 'Greeting::Greets', 'Greeting::Waves']),
            );
            await extension.run();

            const passed = (extension.testRuns()[0].passed as Mock).mock.calls.map(
                ([item]) => (item as TestItem).id,
            );
            expect(passed).toEqual(expect.arrayContaining(['Greeting::Greets', 'Greeting::Waves']));
        });
    },
);
