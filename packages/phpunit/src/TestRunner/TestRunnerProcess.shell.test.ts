import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { givenCommand } from '../../test-support/testCommand';
import { TestRunner } from './TestRunner';
import { TestRunnerProcess } from './TestRunnerProcess';

const isRunning = (pid: number) => {
    try {
        process.kill(pid, 0);
        return true;
    } catch {
        return false;
    }
};

let cwd: string;

beforeEach(async () => {
    cwd = await mkdtemp(join(tmpdir(), 'phpunit-shell-'));
    await writeFile(
        join(cwd, 'phpunit.js'),
        `require('node:fs').writeFileSync('pid', String(process.pid)); setTimeout(() => {}, 20000);`,
    );
});
afterEach(async () => rm(cwd, { recursive: true, force: true, maxRetries: 10 }));

it('stops the tests, not only the shell that started them', async () => {
    const command = givenCommand(
        {
            command: `echo ready && \${php} \${phpunit} \${phpunitargs} && echo done`,
            php: 'node',
            phpunit: 'phpunit.js',
        },
        cwd,
    );
    const testRun = new TestRunnerProcess(command, new TestRunner());
    const finished = testRun.run();
    const pid = await vi.waitFor(
        async () => {
            const written = Number(await readFile(join(cwd, 'pid'), 'utf8'));
            expect(written).toBeGreaterThan(0);
            return written;
        },
        { timeout: 8000 },
    );
    expect(isRunning(pid)).toBe(true);

    testRun.abort();
    await finished;

    await vi.waitFor(() => expect(isRunning(pid)).toBe(false), { timeout: 5000 });
}, 15000);
