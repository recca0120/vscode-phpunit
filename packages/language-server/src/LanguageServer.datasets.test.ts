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

const rowsTest = `<?php

use PHPUnit\\Framework\\TestCase;

class RowsTest extends TestCase
{
    public static function rows(): iterable
    {
        yield strrev('ab') => [1];
    }

    /** @dataProvider rows */
    public function test_rows(int $row): void
    {
        $this->assertSame(1, $row);
    }
}
`;

const phpunit = `<?php
$name = 'test_rows with data set "ba"';
$hint = 'php_qn://' . getcwd() . '/tests/RowsTest.php::\\\\RowsTest::' . $name;
echo "##teamcity[testStarted name='$name' locationHint='$hint' flowId='1']\\n";
echo "##teamcity[testFinished name='$name' duration='0' flowId='1']\\n";
`;

describe('data sets that only the test run reveals', () => {
    let root: string;
    let editor: Awaited<ReturnType<typeof startEditor>>;

    beforeAll(async () => initTreeSitter());

    beforeEach(async () => {
        root = await realpath(await mkdtemp(join(tmpdir(), 'phpunit-language-server-')));
        await mkdir(join(root, 'tests'));
        await writeFile(join(root, 'phpunit.xml'), phpunitXml);
        await writeFile(join(root, 'tests/RowsTest.php'), rowsTest);
        await writeFile(join(root, 'phpunit.php'), phpunit);
    });
    afterEach(async () => {
        editor.close();
        await rm(root, { recursive: true, force: true });
    });

    it('announces a new data set before its result, and only once', async () => {
        const folder = URI.file(root).toString();
        editor = await startEditor([folder]);
        editor.settings = { 'phpunit.php': 'php', 'phpunit.phpunit': 'phpunit.php' };
        await editor.list(folder, [URI.file(join(root, 'tests/RowsTest.php')).toString()]);

        await editor.run(folder);
        await editor.run(folder);

        expect(editor.received).toEqual([
            'added Rows::Rows with data set "ba" to Rows::Rows',
            'started Rows::Rows with data set "ba"',
            'started Rows::Rows with data set "ba"',
        ]);
    });
});
