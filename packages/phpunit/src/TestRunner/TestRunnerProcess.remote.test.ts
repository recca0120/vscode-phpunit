import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { givenCommand } from '../../test-support/testCommand';
import { TestRunner } from './TestRunner';

const container = `#!/usr/bin/env node
const { appendFileSync, existsSync } = require('node:fs');
const args = process.argv.slice(2);
appendFileSync('calls', JSON.stringify(args) + '\\n');
if (!args.includes('-r')) {
    const print = () => {
        if (existsSync('silent')) return;
        clearInterval(timer);
        console.log("##teamcity[testCount count='1' flowId='4242']");
    };
    const timer = setInterval(print, 20);
    if (!existsSync('quick')) setTimeout(() => {}, 20000);
}
`;
const template = `\${php} \${phpargs} \${phpunit} \${phpunitargs}`;

describe.skipIf(process.platform === 'win32')('cancelling tests that run elsewhere', () => {
    let cwd: string;

    beforeEach(async () => {
        cwd = await mkdtemp(join(tmpdir(), 'phpunit-remote-'));
        await writeFile(join(cwd, 'container'), container);
        await chmod(join(cwd, 'container'), 0o755);
    });
    afterEach(async () => rm(cwd, { recursive: true, force: true, maxRetries: 10 }));

    const calls = async () =>
        (await readFile(join(cwd, 'calls'), 'utf8').catch(() => ''))
            .split('\n')
            .filter(Boolean)
            .map((line) => JSON.parse(line) as string[]);

    const stopCalls = async () => (await calls()).filter((args) => args.includes('-r'));

    const start = (command: string, php = 'php') => {
        const lines: string[] = [];
        const runner = new TestRunner();
        runner.observe({ line: (line) => lines.push(line) });
        const testRun = runner.run(
            givenCommand({ command, php, phpunit: 'vendor/bin/phpunit' }, cwd),
        );

        return { testRun, lines, finished: testRun.run() };
    };

    it.each([
        ['a command', `./container exec app ${template}`, ['exec', 'app', 'php', '-r']],
        [
            'a command joined with &&',
            `true && ./container exec app ${template}`,
            ['exec', 'app', 'php', '-r'],
        ],
    ])(
        'stops the process that %s started',
        async (_, command, sent) => {
            const { testRun, lines, finished } = start(command);
            await vi.waitFor(() => expect(lines).toHaveLength(1), { timeout: 8000 });

            testRun.abort();
            await finished;

            await vi.waitFor(async () => expect(await stopCalls()).toHaveLength(1), {
                timeout: 8000,
            });
            const [stop] = await stopCalls();
            expect(stop.slice(0, 4)).toEqual(sent);
            expect(stop.slice(5)).toEqual(['4242', '--colors=always', '--teamcity']);
        },
        20000,
    );

    it('ends at once and stops the process as soon as its id is known', async () => {
        await writeFile(join(cwd, 'silent'), '');
        const { testRun, lines, finished } = start(`./container exec app ${template}`);
        await vi.waitFor(async () => expect(await calls()).toHaveLength(1), { timeout: 8000 });

        testRun.abort();
        await finished;
        expect(await stopCalls()).toEqual([]);
        await rm(join(cwd, 'silent'));

        await vi.waitFor(async () => expect(await stopCalls()).toHaveLength(1), { timeout: 8000 });
        expect((await stopCalls())[0].slice(5)).toEqual(['4242', '--colors=always', '--teamcity']);
        expect(lines).toEqual([]);
    }, 20000);

    it('stops the tests that never told their process id', async () => {
        await writeFile(join(cwd, 'silent'), '');
        const { testRun, finished } = start(`./container exec app ${template}`);
        await vi.waitFor(async () => expect(await calls()).toHaveLength(1), { timeout: 8000 });

        testRun.abort();
        await finished;

        await vi.waitFor(async () => expect(await stopCalls()).toHaveLength(1), { timeout: 8000 });
        expect((await stopCalls())[0].slice(5)).toEqual(['0', '--colors=always', '--teamcity']);
    }, 20000);

    it('sends nothing for tests that already ended', async () => {
        await writeFile(join(cwd, 'quick'), '');
        const { testRun, lines, finished } = start(`./container exec app ${template}`);
        await finished;
        expect(lines).toContain("##teamcity[testCount count='1' flowId='4242']");

        testRun.abort();
        await new Promise((resolve) => setTimeout(resolve, 500));

        expect(await calls()).toHaveLength(1);
    }, 20000);

    it.each([
        ['the tests run here', template, './container'],
        ['the command has its own test binary', `./container run-tests \${phpunitargs}`, 'php'],
    ])(
        'sends nothing when %s',
        async (_, command, php) => {
            const { testRun, lines, finished } = start(command, php);
            await vi.waitFor(() => expect(lines).toHaveLength(1), { timeout: 8000 });

            testRun.abort();
            await finished;
            await new Promise((resolve) => setTimeout(resolve, 500));

            expect(await calls()).toHaveLength(1);
        },
        20000,
    );
});
