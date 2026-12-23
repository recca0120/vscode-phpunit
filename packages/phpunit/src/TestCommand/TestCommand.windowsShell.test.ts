import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const platform = process.platform;
const setPlatform = (value: string) => Object.defineProperty(process, 'platform', { value });

describe('TestCommand with shell operators on Windows', () => {
    beforeEach(() => {
        setPlatform('win32');
        vi.resetModules();
    });
    afterEach(() => {
        setPlatform(platform);
        vi.resetModules();
    });

    const commandLineOf = async (command: string, filter: string, cwd?: string) => {
        const { givenCommand } = await import('../../test-support/testCommand');

        return givenCommand({ command, phpunit: 'phpunit' }, cwd)
            .withArguments(`--filter='${filter}'`)
            .build().runtime;
    };

    it.each([
        ['&', 'a & b', '"--filter=a & b"'],
        ['a double quote', 'say "hi"', '"--filter=say "\\^""hi"\\^"""'],
        ['a variable', '%PATH%', '"--filter="^%"PATH"^%""'],
    ])('keeps %s in a test name away from cmd.exe', async (_, filter, quoted) => {
        expect(await commandLineOf(`cd app && \${php} \${phpunit} \${phpunitargs}`, filter)).toBe(
            `cd app && php phpunit ${quoted} --colors=always --teamcity`,
        );
    });

    it('keeps a folder that ends with a backslash as one argument', async () => {
        expect(await commandLineOf(`cd \${workspaceFolder} && \${php}`, 'a', 'C:\\my app\\')).toBe(
            'cd "C:\\my app\\\\" && php',
        );
    });

    it('keeps a test name inside sh -c "" away from cmd.exe', async () => {
        expect(
            await commandLineOf(
                `cd app && docker exec app sh -c "\${php} \${phpunit} \${phpunitargs}"`,
                '%PATH% "a"',
            ),
        ).toBe(
            `cd app && docker exec app sh -c "php phpunit '--filter="^%"PATH"^%" "\\^""a"\\^""' --colors=always --teamcity"`,
        );
    });
});
