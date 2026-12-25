import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { initTreeSitter } from '@vscode-phpunit/phpunit';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { type ExtensionContext, Uri } from 'vscode';
import { createExtensionContext } from '../fakes/extensionContext';
import { openWorkspace } from '../fakes/openWorkspace';
import { createTextDocument } from '../fakes/textDocument';
import { openTextDocument } from '../fakes/vscodeEvents';
import { activateExtension } from '../test-support/harness';
import { allIds } from '../test-support/testItems';

const phpunitXml = `<?xml version="1.0" encoding="UTF-8"?>
<phpunit>
    <testsuites>
        <testsuite name="default">
            <directory>tests</directory>
        </testsuite>
    </testsuites>
</phpunit>
`;

const testClass = (name: string) => `<?php

use PHPUnit\\Framework\\TestCase;

class ${name} extends TestCase
{
    public function test_it_works(): void
    {
        $this->assertTrue(true);
    }
}
`;

describe('test files that open after the extension started', () => {
    let tmp: string;
    let context: ExtensionContext;

    beforeAll(async () => initTreeSitter());

    beforeEach(async () => {
        tmp = await realpath(await mkdtemp(join(tmpdir(), 'vscode-phpunit-')));
        context = createExtensionContext();
        for (const [file, content] of Object.entries({
            'phpunit.xml': phpunitXml,
            'tests/ATest.php': testClass('ATest'),
        })) {
            await mkdir(dirname(join(tmp, file)), { recursive: true });
            await writeFile(join(tmp, file), content);
        }
        await openWorkspace({ root: tmp, settings: { php: 'php' } });
    });
    afterEach(async () => {
        vi.clearAllMocks();
        await rm(tmp, { recursive: true, force: true });
    });

    const addFile = async (name: string) => {
        const file = join(tmp, 'tests', `${name}.php`);
        await writeFile(file, testClass(name));
        return Uri.file(file);
    };

    it('lists the file of a document that gets opened', async () => {
        const { controller, resolve } = await activateExtension(context);
        await resolve();
        const uri = await addFile('BTest');
        expect(allIds(controller.items)).not.toContain('B::It works');

        await openTextDocument(createTextDocument(testClass('BTest'), uri));

        await vi.waitFor(() => expect(allIds(controller.items)).toContain('B::It works'));
    });

    it('lists the file of a test item that gets resolved', async () => {
        const { controller, resolve } = await activateExtension(context);
        await resolve();
        const uri = await addFile('BTest');

        await controller.resolveHandler?.(controller.createTestItem('b', 'b', uri));

        expect(allIds(controller.items)).toContain('B::It works');
    });
});
