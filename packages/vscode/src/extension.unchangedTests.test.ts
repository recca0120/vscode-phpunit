import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { initTreeSitter } from '@vscode-phpunit/phpunit';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExtensionContext } from 'vscode';
import { createExtensionContext } from '../fakes/extensionContext';
import { invalidatedResults } from '../fakes/invalidatedResults';
import { openWorkspace } from '../fakes/openWorkspace';
import { activateExtension } from '../test-support/harness';
import { stubs } from '../test-support/support';
import { createTemporaryDirectory, temporaryFiles } from '../test-support/temporaryWorkspace';
import { allIds, allItems } from '../test-support/testItems';

const phpunitXml = `<?xml version="1.0" encoding="UTF-8"?>
<phpunit>
    <testsuites>
        <testsuite name="default">
            <directory>tests</directory>
        </testsuite>
    </testsuites>
</phpunit>
`;

const baseCase = (...methods: string[]) => `<?php

use PHPUnit\\Framework\\TestCase;

abstract class BaseCase extends TestCase
{
${methods.map((method) => `    public function ${method}(): void { $this->assertTrue(true); }`).join('\n')}
}
`;

const childTest = `<?php

require_once __DIR__.'/BaseCase.php';

class ChildTest extends BaseCase
{
    /** @dataProvider keys */
    #[\\PHPUnit\\Framework\\Attributes\\DataProvider('keys')]
    public function test_keys(int $value): void
    {
        $this->assertSame(1, $value);
    }

    public static function keys(): array
    {
        return [strrev('ab') => [1]];
    }
}
`;

const discovered = ['Child', 'Child::Keys'];
const afterRun = [...discovered, 'Child::Keys with data set "ba"'];

describe.each(stubs.phpUnit)('tests that stay the same on PHPUnit $name', ({ root, binary }) => {
    let tmp: string;
    let context: ExtensionContext;
    const { writeFiles, changeFile } = temporaryFiles(() => tmp);

    beforeAll(async () => initTreeSitter());

    beforeEach(async () => {
        tmp = await createTemporaryDirectory();
        context = createExtensionContext();
        await writeFiles({
            'phpunit.xml': phpunitXml,
            'tests/BaseCase.php': baseCase('helper'),
            'tests/ChildTest.php': childTest,
        });
        await openWorkspace({ root: tmp, settings: { php: 'php', phpunit: join(root, binary) } });
    });
    afterEach(async () => {
        vi.clearAllMocks();
        await rm(tmp, { recursive: true, force: true });
    });

    const givenTestsThatRan = async () => {
        const extension = await activateExtension(context);
        await extension.resolve();
        const { controller } = extension;
        expect(allIds(controller.items)).toEqual(discovered);
        await extension.run();
        expect(allIds(controller.items)).toEqual(afterRun);
        const outdated = invalidatedResults(controller);
        outdated.length = 0;

        return { extension, items: controller.items, outdated };
    };

    it('keeps the items and marks their results outdated when only a helper of the parent class changes', async () => {
        const { extension, items, outdated } = await givenTestsThatRan();
        const before = allItems(items);

        await changeFile('tests/BaseCase.php', baseCase('helper', 'other_helper'));
        await vi.waitFor(() => expect(outdated).toEqual(afterRun));

        const after = allItems(items);
        expect(after.map(({ id }) => id)).toEqual(afterRun);
        expect(after.every((item, index) => item === before[index])).toBe(true);

        await extension.run();
        expect(allIds(items)).toEqual(afterRun);
        expect(extension.testRuns()[1].passed).toHaveBeenCalledWith(before[2], expect.anything());
    });

    it('lists a test added to the parent class', async () => {
        const { items } = await givenTestsThatRan();

        await changeFile('tests/BaseCase.php', baseCase('helper', 'test_shared'));

        await vi.waitFor(() => expect(allIds(items)).toEqual([...discovered, 'Child::Shared']));
    });

    it('forgets the reported data sets when the test file itself changes', async () => {
        const { items, outdated } = await givenTestsThatRan();

        await changeFile('tests/ChildTest.php', childTest.replace("strrev('ab')", "strrev('cd')"));
        await vi.waitFor(() => expect(outdated).toEqual(discovered));

        expect(allIds(items)).toEqual(discovered);
    });
});
