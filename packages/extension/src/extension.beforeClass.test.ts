import { join } from 'node:path';
import { initTreeSitter } from '@vscode-phpunit/phpunit';
import { fixturePath } from '@vscode-phpunit/phpunit/testing';
import { afterEach, beforeAll, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import type { ExtensionContext, TestItem, TestMessage } from 'vscode';
import { createExtensionContext } from '../fakes/extensionContext';
import { openWorkspace } from '../fakes/openWorkspace';
import { activateExtension } from '../test-support/harness';
import { stubs } from '../test-support/support';

const failing = 'Failing Class (Regressions\\FailingClass)::One';
const skipped = 'Skipped Class (Regressions\\SkippedClass)::One';
const working = 'Working Class (Regressions\\WorkingClass)::One';

const runners = [
    ...stubs.phpUnit.map((stub) => ({ ...stub, runner: 'PHPUnit' })),
    ...stubs.paratest.map((stub) => ({ ...stub, runner: 'ParaTest' })),
];

describe.each(runners)('$runner $name', ({ binary }) => {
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
                args: ['-c', join(root, 'before-class/phpunit.xml')],
            },
        });
    });
    afterEach(() => vi.clearAllMocks());

    it('gives the tests of a class the result of its setUpBeforeClass', async () => {
        const extension = await activateExtension(context);
        await extension.run();

        const [run] = extension.testRuns();
        const calls = (method: unknown) => (method as Mock).mock.calls as [TestItem, TestMessage][];
        const ids = (method: unknown) => calls(method).map(([item]) => item.id);

        const failures = [...calls(run.failed), ...calls(run.errored)];
        expect(failures.map(([item, { message }]) => [item.id, message])).toEqual([
            [failing, expect.stringContaining('no database')],
        ]);
        expect(ids(run.skipped)).toEqual([skipped]);
        expect(ids(run.passed)).toEqual([working]);
        expect(run.end).toHaveBeenCalledTimes(1);
    });
});
