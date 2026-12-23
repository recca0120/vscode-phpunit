import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { givenCommand } from '../../test-support/testCommand';

const filter = `--filter=^.*::(it's a "test" & more)( with data set .*)?$`;
const received = [filter, '--colors=always', '--teamcity'];

describe('TestCommand with shell operators in phpunit.command', () => {
    let cwd: string;

    beforeAll(async () => {
        cwd = await mkdtemp(join(tmpdir(), 'my project-'));
        await writeFile(
            join(cwd, 'phpunit.js'),
            'console.log(JSON.stringify(process.argv.slice(2)));',
        );
    });
    afterAll(async () => rm(cwd, { recursive: true, force: true }));

    const run = (command: string, args = `--filter='^.*::(test_passed)( with data set .*)?$'`) => {
        const {
            runtime,
            args: spawnArgs,
            options,
        } = givenCommand({ command, php: 'node', phpunit: 'phpunit.js' }, cwd)
            .withArguments(args)
            .build();
        const { stdout, stderr } = spawnSync(runtime, spawnArgs, { ...options, encoding: 'utf8' });

        return { lines: stdout.trim().split(/\r?\n/), stderr };
    };
    const passed = JSON.stringify([
        '--filter=^.*::(test_passed)( with data set .*)?$',
        '--colors=always',
        '--teamcity',
    ]);

    it.each([
        ['&&', `echo ready && \${php} \${phpunit} \${phpunitargs}`],
        [
            '&& and quoted variables',
            `echo ready && "\${php}" \${phpargs} "\${phpunit}" \${phpunitargs}`,
        ],
        ['&& without the command template', 'echo ready && '],
        [
            '&& and a folder with a space in its name',
            `echo ready && cd \${workspaceFolder} && \${php} \${phpunit} \${phpunitargs}`,
        ],
    ])('runs both commands with %s', (_, command) => {
        const { lines } = run(command);

        expect(lines.map((line) => line.trim())).toEqual(['ready', passed]);
    });

    describe.skipIf(process.platform === 'win32')('in a POSIX shell', () => {
        it.each([
            [';', `echo ready; \${php} \${phpunit} \${phpunitargs}`],
            [
                'a redirect and sh -c "" (#416)',
                `echo ready; ls missing 2>/dev/null; sh -c "while ! true >/dev/null; do sleep 1; done; \${php} \${phpunit} \${phpunitargs}"`,
            ],
            ["sh -c ''", `echo ready; sh -c 'true; \${php} \${phpunit} \${phpunitargs}'`],
            ['a pipe', `echo ready; \${php} \${phpunit} \${phpunitargs} | cat`],
            ['||', `echo ready; false || \${php} \${phpunit} \${phpunitargs}`],
            ['an environment variable', `echo ready; A=1 \${php} \${phpunit} \${phpunitargs}`],
        ])('runs every command with %s', (_, command) => {
            expect(run(command)).toEqual({ lines: ['ready', passed], stderr: '' });
        });

        it.each([
            ['outside quotes', `true; \${php} \${phpunit} \${phpunitargs}`],
            ['inside sh -c ""', `true; sh -c "\${php} \${phpunit} \${phpunitargs}"`],
            ["inside sh -c ''", `true; sh -c '\${php} \${phpunit} \${phpunitargs}'`],
        ])('keeps quotes and symbols in a filter %s', (_, command) => {
            const spec = givenCommand({ command, php: 'node', phpunit: 'phpunit.js' }, cwd)
                .withArguments(`--filter="^.*::(it's a \\"test\\" & more)( with data set .*)?$"`)
                .build();
            const { stdout } = spawnSync(spec.runtime, spec.args, {
                ...spec.options,
                encoding: 'utf8',
            });

            expect(JSON.parse(stdout).map((arg: string) => arg.replace(/\\"/g, '"'))).toEqual(
                received,
            );
        });
    });

    it.each([
        ['inside quotes', `docker exec app sh -c "cd /app && \${php} \${phpunit} \${phpunitargs}"`],
        ['without spaces', `docker exec -e LIST=a;b|c app \${php} \${phpunit} \${phpunitargs}`],
        ['for the shell on the other side of ssh', `ssh user@host cd /app; \${php} \${phpunit}`],
        ['escaped', `find . -exec \${php} \${phpunit} {} \\;`],
    ])('does not use a shell for operators %s', (_, command) => {
        const { runtime, options } = givenCommand({ command, phpunit: 'phpunit.js' }).build();

        expect(runtime).toMatch(/^(docker|ssh|find)$/);
        expect(options.shell).toBeUndefined();
    });

    it('quotes the arguments again for the shell on the other side of ssh', () => {
        const { runtime } = givenCommand({
            command: `echo ready && ssh user@host \${php} \${phpunit} \${phpunitargs}`,
            phpunit: 'vendor/bin/phpunit',
        })
            .withArguments('--filter=(a|b)')
            .build();

        expect(runtime).toContain(
            process.platform === 'win32'
                ? `vendor/bin/phpunit "'--filter=(a|b)'"`
                : `vendor/bin/phpunit ''\\''--filter=(a|b)'\\'''`,
        );
    });
});
