import { symlinkSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { initTreeSitter } from '@vscode-phpunit/phpunit';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createExtensionContext } from '../fakes/extensionContext';
import { openWorkspace } from '../fakes/openWorkspace';
import { activateExtension } from '../test-support/harness';
import { stubs } from '../test-support/support';
import { createTemporaryDirectory, temporaryFiles } from '../test-support/temporaryWorkspace';

const configuration = `<?xml version="1.0"?>
<phpunit bootstrap="Bootstrap.php">
    <testsuite name="default">
        <directory suffix="Test.php">./</directory>
    </testsuite>
</phpunit>
`;

const thingTest = `<?php

use PHPUnit\\Framework\\TestCase;

class ThingTest extends TestCase
{
    public function test_runs_in_the_folder_of_phpunit_xml(): void
    {
        $this->assertFileExists('ThingTest.php');
    }
}
`;

const [phpUnit] = stubs.phpUnit;

describe.skipIf(!phpUnit)('phpunit.xml in a subfolder', () => {
    let root: string;
    const { writeFiles } = temporaryFiles(() => root);

    beforeAll(async () => initTreeSitter());
    beforeEach(async () => {
        root = await createTemporaryDirectory();
        await writeFiles({
            'tst/phpunit.xml': configuration,
            'tst/Bootstrap.php': "<?php require '../vendor/autoload.php';\n",
            'tst/ThingTest.php': thingTest,
        });
        const vendor = resolve(phpUnit.root, dirname(phpUnit.binary), '..');
        symlinkSync(vendor, join(root, 'vendor'), 'junction');
    });
    afterEach(async () => {
        vi.clearAllMocks();
        await rm(root, { recursive: true, force: true });
    });

    it.each([
        ['relative paths', 'vendor/bin/phpunit', 'tst/phpunit.xml'],
        [
            'absolute paths',
            `\${workspaceFolder}/vendor/bin/phpunit`,
            `\${workspaceFolder}/tst/phpunit.xml`,
        ],
    ])('runs the tests in that folder with %s in the settings', async (_, phpunit, file) => {
        await openWorkspace({
            root,
            settings: { php: 'php', phpunit, args: ['--configuration', file] },
        });
        const extension = await activateExtension(createExtensionContext());

        await extension.run();

        expect(extension.testRuns()[0].passed).toHaveBeenCalledTimes(1);
    });
});
