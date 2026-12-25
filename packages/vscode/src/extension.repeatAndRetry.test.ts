import { join } from 'node:path';
import { initTreeSitter } from '@vscode-phpunit/phpunit';
import { fixturePath } from '@vscode-phpunit/phpunit/testing';
import { afterEach, beforeAll, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import type { ExtensionContext, TestItem, TestMessage } from 'vscode';
import { createExtensionContext } from '../fakes/extensionContext';
import { openWorkspace } from '../fakes/openWorkspace';
import { activateExtension } from '../test-support/harness';
import { stubs } from '../test-support/support';
import { childIds } from '../test-support/testItems';

const test = (name: string) => `Repeated (Regressions\\Repeated)::${name}`;

describe.each(stubs.phpUnit)('PHPUnit $name ($phpUnitVersion)', ({ binary }) => {
    const root = fixturePath('phpunit-regressions');
    let context: ExtensionContext;

    beforeAll(async () => initTreeSitter());

    beforeEach(async () => {
        context = createExtensionContext();
        await openWorkspace({
            root,
            settings: {
                php: 'php',
                phpunit: join(fixturePath('phpunit-stub'), binary),
                args: ['-c', join(root, 'repeat-and-retry/phpunit.xml')],
            },
        });
    });
    afterEach(() => vi.clearAllMocks());

    it('shows one result with its message for a repeated or retried test', async () => {
        const extension = await activateExtension(context);
        await extension.run();

        const [run] = extension.testRuns();
        const calls = (method: unknown) => (method as Mock).mock.calls as [TestItem, TestMessage][];
        const ids = (method: unknown) => new Set(calls(method).map(([item]) => item.id));
        const messageOf = (id: string) =>
            calls(run.failed).find(([item, { message }]) => item.id === id && message)?.[1].message;
        const rows = test('Repeat rows');

        expect(messageOf(test('Repeat fails'))).toContain('repeat failed');
        expect(messageOf(test('Retry fails'))).toContain('retry failed');
        expect(messageOf(`${rows} with data set "two"`)).toContain('row failed');
        expect(ids(run.skipped)).toEqual(new Set([test('Repeat skipped')]));
        expect(ids(run.passed)).toContain(test('Repeat passes'));
        expect(ids(run.passed)).toContain(`${rows} with data set "one"`);
        expect(ids(run.passed)).not.toContain(test('Repeat fails'));
        expect(ids(run.passed)).not.toContain(test('Repeat skipped'));
        expect(childIds(extension.controller.items, rows)).toEqual([
            `${rows} with data set "one"`,
            `${rows} with data set "two"`,
        ]);
    });
});
