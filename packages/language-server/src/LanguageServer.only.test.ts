import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initTreeSitter } from '@vscode-phpunit/phpunit';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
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

describe('Pest ->only()', () => {
    let root: string;
    let editor: Awaited<ReturnType<typeof startEditor>>;

    beforeAll(async () => initTreeSitter());

    beforeEach(async () => {
        root = await realpath(await mkdtemp(join(tmpdir(), 'phpunit-language-server-')));
        await mkdir(join(root, 'tests'));
        await writeFile(join(root, 'phpunit.xml'), phpunitXml);
        await writeFile(join(root, 'pest.php'), '<?php');
        await writeFile(
            join(root, 'tests/OnlyTest.php'),
            `<?php
test('marked', fn () => expect(true)->toBeTrue())->only();
test('plain', fn () => expect(true)->toBeTrue());
`,
        );
    });
    afterEach(async () => {
        editor.close();
        await rm(root, { recursive: true, force: true });
    });

    it('answers a run with the tests that Pest leaves out', async () => {
        const folder = URI.file(root).toString();
        editor = await startEditor([folder]);
        editor.settings = { 'phpunit.php': 'php', 'phpunit.phpunit': 'pest.php' };
        await editor.list(folder, [URI.file(join(root, 'tests/OnlyTest.php')).toString()]);

        const { notRunByOnly } = await editor.run(folder, undefined, ['tests/OnlyTest.php::plain']);

        expect(notRunByOnly).toEqual(['tests/OnlyTest.php::plain']);
    });
});
