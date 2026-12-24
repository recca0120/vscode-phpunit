import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { initTreeSitter } from '@vscode-phpunit/phpunit';
import { afterEach, beforeAll, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import type { ExtensionContext } from 'vscode';
import { createExtensionContext } from '../fakes/extensionContext';
import { openWorkspace } from '../fakes/openWorkspace';
import { activateExtension } from '../test-support/harness';
import { createTemporaryDirectory, temporaryFiles } from '../test-support/temporaryWorkspace';
import { allIds, filesOf } from '../test-support/testItems';

const configuration = `<?xml version="1.0" encoding="UTF-8"?>
<phpunit>
    <testsuites>
        <testsuite name="default">
            <directory>tests</directory>
        </testsuite>
    </testsuites>
</phpunit>
`;

const composer = JSON.stringify({ autoload: { 'psr-4': { 'App\\': 'src/' } } });

const rows = (name: string) => `<?php
namespace App;
class Rows
{
    public static function rows(): array { return ['${name}' => [1]]; }
}
`;

const baseCase = (method: string) => `<?php
namespace App;
abstract class BaseCase extends \\PHPUnit\\Framework\\TestCase
{
    public function ${method}(): void { $this->assertTrue(true); }
}
`;

const childTest = `<?php
use PHPUnit\\Framework\\Attributes\\DataProviderExternal;
class ChildTest extends \\App\\BaseCase
{
    #[DataProviderExternal(\\App\\Rows::class, 'rows')]
    public function test_rows(int $number): void { $this->assertGreaterThan(0, $number); }
}
`;

const service = (value: number) => `<?php
namespace App;
class Service { public const VALUE = ${value}; }
`;

describe('files outside the test directories that Composer autoloads', () => {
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

    const givenProject = async () => {
        await writeFiles({
            'phpunit.xml': configuration,
            'composer.json': composer,
            'src/Rows.php': rows('first'),
            'src/BaseCase.php': baseCase('test_base'),
            'src/Service.php': service(1),
            'src/HiddenTest.php': childTest.replace('ChildTest', 'HiddenTest'),
            'tests/ChildTest.php': childTest,
        });
        await openWorkspace({ root: tmp, settings: { php: 'php' } });
        const extension = await activateExtension(context);
        await extension.resolve();

        return extension;
    };

    it('lists only the tests in the test directories', async () => {
        const { controller } = await givenProject();

        expect(filesOf(controller.items)).toEqual([join(tmp, 'tests/ChildTest.php')]);
    });

    it('updates the data sets when their provider changes', async () => {
        const { items } = (await givenProject()).controller;
        expect(allIds(items)).toContain('Child::Rows with data set "first"');

        await changeFile('src/Rows.php', rows('second'));

        await vi.waitFor(() =>
            expect(allIds(items)).toContain('Child::Rows with data set "second"'),
        );
        expect(allIds(items)).not.toContain('Child::Rows with data set "first"');
    });

    it('updates the inherited tests when the parent changes, is deleted and comes back', async () => {
        const { items } = (await givenProject()).controller;
        expect(allIds(items)).toContain('Child::Base');

        await changeFile('src/BaseCase.php', baseCase('test_renamed'));
        await vi.waitFor(() => expect(allIds(items)).toContain('Child::Renamed'));

        await deleteFile('src/BaseCase.php');
        await vi.waitFor(() => expect(allIds(items)).not.toContain('Child::Renamed'));

        await createFile('src/BaseCase.php', baseCase('test_again'));
        await vi.waitFor(() => expect(allIds(items)).toContain('Child::Again'));
    });

    it('reruns everything in a continuous run only for a file that the tests use', async () => {
        const extension = await givenProject();
        const { controller } = extension;
        await extension.run(undefined, { continuous: true });
        const createTestRun = controller.createTestRun as Mock;
        createTestRun.mockClear();

        await changeFile('src/Service.php', service(2));
        await changeFile('src/Rows.php', rows('second'));

        await vi.waitFor(() =>
            expect(allIds(controller.items)).toContain('Child::Rows with data set "second"'),
        );
        await vi.waitFor(() => expect(createTestRun).toHaveBeenCalled());
        await new Promise((resolve) => setTimeout(resolve, 300));
        expect(createTestRun).toHaveBeenCalledTimes(1);
    });
});
