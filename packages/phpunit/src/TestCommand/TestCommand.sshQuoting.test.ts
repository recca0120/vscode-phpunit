import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const platform = process.platform;
const setPlatform = (value: string) => Object.defineProperty(process, 'platform', { value });

describe.each([
    {
        os: 'win32',
        singleQuoted: `'cd /app; php vendor/bin/phpunit "'\\''--filter=(a|b)'\\''" --colors=always --teamcity'`,
        path: `"'/opt/R&D/php'"`,
        folder: `"'/srv/R&D'"`,
    },
    {
        os: 'linux',
        singleQuoted: `'cd /app; php vendor/bin/phpunit '\\''--filter=(a|b)'\\'' --colors=always --teamcity'`,
        path: `"'/opt/R&D/php'"`,
        folder: `''\\''/srv/R&D'\\'''`,
    },
])('TestCommand with ssh after a shell operator on $os', ({ os, singleQuoted, path, folder }) => {
    beforeEach(() => {
        setPlatform(os);
        vi.resetModules();
    });
    afterEach(() => {
        setPlatform(platform);
        vi.resetModules();
    });

    const commandLineOf = async (ssh: string, php = 'php') => {
        const { givenCommand } = await import('../../test-support/testCommand');

        return givenCommand(
            { command: `echo ready && ${ssh}`, php, phpunit: 'vendor/bin/phpunit' },
            '/srv/R&D',
        )
            .withArguments('--filter=(a|b)')
            .build().runtime;
    };

    it('keeps the arguments inside single quotes that the other side reads', async () => {
        expect(
            await commandLineOf(`ssh user@host 'cd /app; \${php} \${phpunit} \${phpunitargs}'`),
        ).toBe(`echo ready && ssh user@host ${singleQuoted}`);
    });

    it('quotes a quoted program again for the other side', async () => {
        expect(await commandLineOf(`ssh user@host "\${php}" \${phpunit}`, '/opt/R&D/php')).toBe(
            `echo ready && ssh user@host ${path} vendor/bin/phpunit`,
        );
    });

    it('quotes a folder again for the other side', async () => {
        expect(await commandLineOf(`ssh user@host ls \${workspaceFolder} \${phpunit}`)).toBe(
            `echo ready && ssh user@host ls ${folder} vendor/bin/phpunit`,
        );
    });
});
