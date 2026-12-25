import { join } from 'node:path';
import { initTreeSitter } from '@vscode-phpunit/phpunit';
import { fixturePath } from '@vscode-phpunit/phpunit/testing';
import { afterEach, beforeAll, describe, expect, it, type Mock, vi } from 'vitest';
import type { TestItem } from 'vscode';
import { createExtensionContext } from '../fakes/extensionContext';
import { openWorkspace } from '../fakes/openWorkspace';
import { activateExtension } from '../test-support/harness';
import { stubs } from '../test-support/support';

const root = fixturePath('pest-similar-titles');
const math = 'tests/Unit/SimilarTitlesTest.php::`math` →';

describe.skipIf(stubs.pest.length === 0)('titles in a describe block that start the same', () => {
    beforeAll(async () => initTreeSitter());
    afterEach(() => vi.clearAllMocks());

    it.each(stubs.pest)('reports each result to its own test on Pest $name', async ({ name }) => {
        await openWorkspace({
            root,
            settings: {
                php: 'php',
                phpunit: `../pest-stub/${name}/vendor/bin/pest`,
                args: [
                    '-c',
                    join(root, 'phpunit.xml'),
                    '--test-directory=../../pest-similar-titles/tests',
                ],
            },
        });
        const extension = await activateExtension(createExtensionContext());
        await extension.resolve();
        await extension.run();

        const passed = (extension.testRuns()[0].passed as Mock).mock.calls
            .map(([item]) => (item as TestItem).id)
            .filter((id) => id.startsWith(math))
            .sort();
        expect(passed).toEqual([
            `${math} it adds 10`,
            `${math} it adds 1000`,
            `${math} it subtracts 10`,
            `${math} it subtracts 10 with data set "(10)"`,
        ]);
    });
});
