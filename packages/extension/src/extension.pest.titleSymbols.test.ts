import { join } from 'node:path';
import { initTreeSitter } from '@vscode-phpunit/phpunit';
import { fixturePath } from '@vscode-phpunit/phpunit/testing';
import { afterEach, beforeAll, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import type { ExtensionContext, TestItem } from 'vscode';
import { createExtensionContext } from '../fakes/extensionContext';
import { openWorkspace } from '../fakes/openWorkspace';
import { activateExtension } from '../test-support/harness';
import { stubs } from '../test-support/support';

const root = fixturePath('pest-title-symbols');
const file = 'tests/Unit/TitleSymbolsTest.php';
const withDataSets = `${file}::it adds 1+1, (really)?`;
const dataSets = [`${withDataSets} with data set "(1)"`, `${withDataSets} with data set "(2)"`];
const filtersDataSets = (stub: string) => !['v2', 'v3'].includes(stub);

describe.skipIf(stubs.pest.length === 0)('titles with regular expression symbols', () => {
    describe.each(stubs.pest)('Pest $name ($pestVersion)', ({ name }) => {
        let context: ExtensionContext;

        beforeAll(async () => initTreeSitter());

        beforeEach(async () => {
            context = createExtensionContext();
            await openWorkspace({
                root,
                settings: {
                    php: 'php',
                    phpunit: `../pest-stub/${name}/vendor/bin/pest`,
                    args: [
                        '-c',
                        join(root, 'phpunit.xml'),
                        '--test-directory=../../pest-title-symbols/tests',
                    ],
                },
            });
        });
        afterEach(() => vi.clearAllMocks());

        const passedWhenRunning = async (include: string) => {
            const extension = await activateExtension(context);
            await extension.resolve();
            await extension.run(include);

            return (extension.testRuns()[0].passed as Mock).mock.calls
                .map(([item]) => item as TestItem)
                .filter((item) => item.children.size === 0)
                .map((item) => item.id)
                .sort();
        };

        it.each([
            ['a test', `${file}::it is it ready?`, [`${file}::it is it ready?`]],
            ['a test with | in its title', `${file}::it splits a|b`, [`${file}::it splits a|b`]],
            ['a test with ^ in its title', `${file}::it raises a^b`, [`${file}::it raises a^b`]],
            [
                'a test with {} in its title',
                `${file}::it repeats a{2}`,
                [`${file}::it repeats a{2}`],
            ],
            ['every data set of a test', withDataSets, dataSets],
            [
                'the tests of a describe block',
                `${file}::\`who is it?\``,
                [`${file}::\`who is it?\` → it greets a user`],
            ],
        ])('runs only %s', async (_, include, expected) => {
            expect(await passedWhenRunning(include)).toEqual(expected);
        });

        it.skipIf(!filtersDataSets(name))('runs only a single data set', async () => {
            expect(await passedWhenRunning(dataSets[0])).toEqual([dataSets[0]]);
        });
    });
});
