import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { initTreeSitter } from '@vscode-phpunit/phpunit';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { URI } from 'vscode-uri';
import { startEditor } from '../test-support/startEditor';

const phpunitXml = `<?xml version="1.0" encoding="UTF-8"?>
<phpunit>
    <testsuites>
        <testsuite name="default">
            <directory>tests</directory>
        </testsuite>
    </testsuites>
</phpunit>
`;

const testCase = (className: string, method: string) => `<?php

use PHPUnit\\Framework\\TestCase;

class ${className} extends TestCase
{
    public function ${method}(): void
    {
        $this->assertTrue(true);
    }
}
`;

describe('projects of the language server', () => {
    let tmp: string;
    let editor: Awaited<ReturnType<typeof startEditor>>;

    const uriOf = (file: string) => URI.file(join(tmp, file)).toString();
    const write = async (file: string, content: string) => {
        await mkdir(dirname(join(tmp, file)), { recursive: true });
        await writeFile(join(tmp, file), content);
    };

    beforeAll(async () => initTreeSitter());

    beforeEach(async () => {
        tmp = await realpath(await mkdtemp(join(tmpdir(), 'phpunit-language-server-')));
        await write('app/phpunit.xml', phpunitXml);
        await write('app/tests/ATest.php', testCase('ATest', 'test_saved'));
    });
    afterEach(async () => {
        editor.close();
        await rm(tmp, { recursive: true, force: true });
    });

    it('lists typed tests only in the innermost folder that holds the file', async () => {
        await write('app/module/phpunit.xml', phpunitXml);
        await write('app/module/tests/BTest.php', testCase('BTest', 'test_saved'));
        const [outer, inner, file] = ['app', 'app/module', 'app/module/tests/BTest.php'].map(uriOf);
        editor = await startEditor([outer, inner]);

        await editor.type(file, testCase('BTest', 'test_typed'));

        await vi.waitFor(() => expect(editor.testsOf(inner)).toEqual({ [file]: ['test_typed'] }));
        await editor.list(outer, []);
        expect(editor.testsOf(outer)).toEqual({});
    });

    it('keeps a test file that is created while the tests are searched', async () => {
        const [folder, file, created] = ['app', 'app/tests/ATest.php', 'app/tests/BTest.php'].map(
            uriOf,
        );
        editor = await startEditor([folder]);
        editor.findFiles = async () => {
            await write('app/tests/BTest.php', testCase('BTest', 'test_created'));
            await editor.list(folder, [created]);

            return [file];
        };

        await editor.reload(folder);

        expect(editor.testsOf(folder)).toEqual({
            [created]: ['test_created'],
            [file]: ['test_saved'],
        });
    });

    it('lists the tests once an unreadable phpunit.xml can be read again', async () => {
        const [folder, file] = ['app', 'app/tests/ATest.php'].map(uriOf);
        await rm(join(tmp, 'app/phpunit.xml'));
        await mkdir(join(tmp, 'app/phpunit.xml'));
        editor = await startEditor([folder]);
        editor.findFiles = async () => [file];

        await editor.open(file, testCase('ATest', 'test_saved'));
        await vi.waitFor(() => expect(editor.logged).toEqual([expect.stringContaining('EISDIR')]));
        await expect(editor.reload(folder)).rejects.toThrow('EISDIR');

        await rm(join(tmp, 'app/phpunit.xml'), { recursive: true });
        await write('app/phpunit.xml', phpunitXml);
        await editor.list(folder, [file]);

        expect(editor.testsOf(folder)).toEqual({ [file]: ['test_saved'] });
    });

    it('leaves no file watcher behind when a folder is removed while it is listed', async () => {
        const folder = uriOf('app');
        editor = await startEditor([folder]);
        await editor.reload(folder);
        expect(editor.watchers.size).toBe(1);
        editor.whenWatching = () => editor.removeFolder(folder);

        await editor.reload(folder);

        await vi.waitFor(() => expect(editor.watchers.size).toBe(0));
    });
});
