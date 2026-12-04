import { initTreeSitter } from '@vscode-phpunit/phpunit';
import { afterEach, beforeAll, beforeEach, describe, it, vi } from 'vitest';
import type { ExtensionContext } from 'vscode';
import { createExtensionContext } from '../fakes/extensionContext';
import { openWorkspace } from '../fakes/openWorkspace';
import { expectSpawned } from '../test-support/process';
import { activateAndRun, stubs } from '../test-support/support';

describe.each(stubs.phpUnit)('PHPUnit $name ($phpUnitVersion)', ({ root, binary, args }) => {
    let context: ExtensionContext;

    beforeAll(async () => initTreeSitter());

    beforeEach(async () => {
        context = createExtensionContext();
        await openWorkspace({
            root,
            settings: { php: 'php', phpunit: binary, args, paths: { [root]: '/var/www' } },
        });
    });
    afterEach(() => vi.clearAllMocks());

    describe('remote paths', () => {
        it('maps the local paths in the command to the remote paths of the paths setting', async () => {
            await activateAndRun(context);

            expectSpawned({
                cwd: root,
                args: [binary, /^--configuration=\/var\/www\/.+phpunit\.xml$/],
            });
        });
    });
});
