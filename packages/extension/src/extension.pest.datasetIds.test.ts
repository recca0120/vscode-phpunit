import { execSync } from 'node:child_process';
import { join } from 'node:path';
import { initTreeSitter } from '@vscode-phpunit/phpunit';
import { fixturePath } from '@vscode-phpunit/phpunit/testing';
import { afterEach, beforeAll, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import type { ExtensionContext, TestItem } from 'vscode';
import { createExtensionContext } from '../fakes/extensionContext';
import { openWorkspace } from '../fakes/openWorkspace';
import { activateExtension } from '../test-support/harness';
import { stubs } from '../test-support/support';
import { allItems } from '../test-support/testItems';

const root = fixturePath('pest-dataset-ids');
const args = ['-c', join(root, 'phpunit.xml'), '--test-directory=../../pest-dataset-ids/tests'];

const v1Root = fixturePath('pest-v1-stub');
const v1Binary = 'vendor/bin/pest';
const v1Php = process.env.PEST_V1_PHP ?? 'php';
const pestV1Runs = (() => {
    try {
        execSync(`${v1Php} -r "exit(PHP_VERSION_ID < 80400 ? 0 : 1);"`);
        execSync(`${v1Php} ${v1Binary} --version`, { cwd: v1Root, timeout: 10000 });
        return true;
    } catch {
        return false;
    }
})();

const ids = (items: TestItem[]) => items.map((item) => item.id).sort();
const dataSetsOf = (items: TestItem[]) =>
    items.filter((item) => item.children.size === 0 && / with data set /.test(item.id));
const parentsOf = (items: TestItem[]) => [
    ...new Set(dataSetsOf(items).flatMap((item) => (item.parent ? [item.parent] : []))),
];

describe('data sets of tests with special names', () => {
    let context: ExtensionContext;

    beforeAll(async () => initTreeSitter());

    beforeEach(() => {
        context = createExtensionContext();
    });
    afterEach(() => vi.clearAllMocks());

    const runAll = async () => {
        const extension = await activateExtension(context);
        await extension.resolve();
        const items = () => allItems(extension.controller.items);
        const discovered = items();
        await extension.run();
        const passed = (extension.testRuns()[0].passed as Mock).mock.calls.map(
            ([item]) => item as TestItem,
        );

        return { extension, discovered, items, passed };
    };

    describe.each(stubs.pest)('Pest $name ($pestVersion)', ({ name }) => {
        beforeEach(async () => {
            await openWorkspace({
                root,
                settings: { php: 'php', phpunit: `../pest-stub/${name}/vendor/bin/pest`, args },
            });
        });

        it('passes every test that has data sets', async () => {
            const { discovered, passed } = await runAll();
            const parents = ids(parentsOf(discovered));

            expect(parents).toHaveLength(8);
            expect(ids(passed).filter((id) => parents.includes(id))).toEqual(parents);
        });

        it('passes the discovered data sets without adding others', async () => {
            const { discovered, items, passed } = await runAll();
            const dataSets = ids(dataSetsOf(discovered));

            expect(dataSets).toHaveLength(16);
            expect(ids(items())).toEqual(ids(discovered));
            expect(ids(passed)).toEqual(expect.arrayContaining(dataSets));
        });
    });

    describe('Pest v1', { skip: !pestV1Runs }, () => {
        beforeEach(async () => {
            await openWorkspace({
                root: v1Root,
                settings: {
                    php: v1Php,
                    phpunit: v1Binary,
                    args: ['-c', 'phpunit.datasets.xml', '--test-directory=modules/datasets/tests'],
                },
            });
        });

        it('passes the discovered data sets without adding others', async () => {
            const { discovered, items, passed } = await runAll();
            const dataSets = ids(dataSetsOf(discovered));

            expect(dataSets).toHaveLength(8);
            expect(ids(items())).toEqual(ids(discovered));
            expect(ids(passed)).toEqual(expect.arrayContaining(dataSets));
        });

        it('runs a single data set after Pest has reported it', async () => {
            const { extension, discovered } = await runAll();

            for (const dataSet of ids(dataSetsOf(discovered)).filter((id) => !id.includes('?'))) {
                await extension.run(dataSet);

                const passed = (extension.testRuns().slice(-1)[0].passed as Mock).mock.calls.map(
                    ([item]) => item as TestItem,
                );
                expect(ids(passed)).toEqual([dataSet]);
            }
        });
    });
});
