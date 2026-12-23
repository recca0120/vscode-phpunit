import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { initTreeSitter, VAR_WORKSPACE_FOLDER } from '@vscode-phpunit/phpunit';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExtensionContext, TestMessage } from 'vscode';
import { createExtensionContext } from '../fakes/extensionContext';
import { openWorkspace } from '../fakes/openWorkspace';
import { activateExtension } from '../test-support/harness';
import { samePath } from '../test-support/paths';
import { createTemporaryDirectory, temporaryFiles } from '../test-support/temporaryWorkspace';

const phpunitXml = `<?xml version="1.0" encoding="UTF-8"?>
<phpunit>
    <testsuites>
        <testsuite name="default">
            <directory>tests</directory>
        </testsuite>
    </testsuites>
</phpunit>
`;

const testCase = `<?php

use PHPUnit\\Framework\\TestCase;

class ATest extends TestCase
{
    public function test_it_fails(): void
    {
        $this->assertTrue(false);
    }
}
`;

const container = `<?php
$file = '/project/tests/ATest.php';
if (! in_array($file, $argv, true)) {
    echo 'Test file "', implode(' ', $argv), '" not found', PHP_EOL;
    exit(1);
}
$location = "php_qn://{$file}::\\\\ATest";
echo "##teamcity[testSuiteStarted name='ATest' locationHint='{$location}' flowId='1']\\n";
echo "##teamcity[testStarted name='test_it_fails' locationHint='{$location}::test_it_fails' flowId='1']\\n";
echo "##teamcity[testFailed name='test_it_fails' message='Failed' details='{$file}:9|n' duration='1' flowId='1']\\n";
echo "##teamcity[testFinished name='test_it_fails' duration='1' flowId='1']\\n";
echo "##teamcity[testSuiteFinished name='ATest' flowId='1']\\n";
`;

describe('a project in a subfolder that is mounted in a container', () => {
    let root: string;
    let context: ExtensionContext;
    const { writeFiles } = temporaryFiles(() => root);

    beforeAll(async () => initTreeSitter());

    beforeEach(async () => {
        root = await createTemporaryDirectory();
        context = createExtensionContext();
        await writeFiles({
            'container.php': container,
            'project/phpunit.xml': phpunitXml,
            'project/tests/ATest.php': testCase,
        });
        await openWorkspace({
            root,
            settings: {
                php: 'php',
                phpunit: 'vendor/bin/phpunit',
                command: `php ../container.php \${phpunitargs}`,
                args: ['-c', 'project/phpunit.xml'],
                paths: { [`${VAR_WORKSPACE_FOLDER}/project`]: '/project' },
            },
        });
    });
    afterEach(async () => {
        vi.clearAllMocks();
        await rm(root, { recursive: true, force: true });
    });

    it('runs a single test and shows its failure in the local file', async () => {
        const extension = await activateExtension(context);
        await extension.resolve();

        await extension.run('A::It fails');

        const { failed } = vi.mocked(extension.testRuns()[0]);
        expect(failed).toHaveBeenCalledTimes(1);
        const message = [failed.mock.calls[0][1]].flat()[0] as TestMessage;
        expect(message.location?.uri.fsPath).toEqual(
            samePath(join(root, 'project/tests/ATest.php')),
        );
    });
});
