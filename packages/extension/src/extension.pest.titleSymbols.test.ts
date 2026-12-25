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
const withDatasets = `${file}::it adds 1+1, (really)?`;
const datasets = [`${withDatasets} with data set "(1)"`, `${withDatasets} with data set "(2)"`];
const filtersDatasets = (stub: string) => !['v2', 'v3'].includes(stub);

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
            ['a test with / in its title', `${file}::it divides a/b`, [`${file}::it divides a/b`]],
            [
                'a test with a comment in its title',
                `${file}::it reads /** a comment */`,
                [`${file}::it reads /** a comment */`],
            ],
            [
                'every data set of a test with / in its title',
                `${file}::it halves 1/2`,
                [
                    `${file}::it halves 1/2 with data set "(1)"`,
                    `${file}::it halves 1/2 with data set "(2)"`,
                ],
            ],
            [
                'the tests of a describe block with / in its title',
                `${file}::\`and/or\``,
                [`${file}::\`and/or\` → it picks one`],
            ],
            ['every data set of a test', withDatasets, datasets],
            [
                'the tests of a describe block',
                `${file}::\`who is it?\``,
                [`${file}::\`who is it?\` → it greets a user`],
            ],
        ])('runs only %s', async (_, include, expected) => {
            expect(await passedWhenRunning(include)).toEqual(expected);
        });

        it.skipIf(!filtersDatasets(name))('runs only a single data set', async () => {
            expect(await passedWhenRunning(datasets[0])).toEqual([datasets[0]]);
        });

        it.skipIf(!filtersDatasets(name))(
            'runs only a single data set of a test with / in its title',
            async () => {
                const dataset = `${file}::it halves 1/2 with data set "(1)"`;

                expect(await passedWhenRunning(dataset)).toEqual([dataset]);
            },
        );
    });
});
