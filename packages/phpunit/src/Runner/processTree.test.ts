import { execFileSync } from 'node:child_process';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('node:child_process', async (importOriginal) => ({
    ...(await importOriginal<typeof import('node:child_process')>()),
    execFileSync: vi.fn(),
}));

const platform = process.platform;
const setPlatform = (value: string) => Object.defineProperty(process, 'platform', { value });
const unusedPid = 2 ** 22 + 1;

describe('stopProcessTree', () => {
    beforeEach(() => vi.resetModules());
    afterEach(() => {
        setPlatform(platform);
        vi.clearAllMocks();
    });

    it('stops the shell and everything it started on Windows', async () => {
        setPlatform('win32');
        const { stopProcessTree } = await import('./processTree');

        stopProcessTree(1234);

        expect(execFileSync).toHaveBeenCalledWith('taskkill', ['/pid', '1234', '/T', '/F'], {
            stdio: 'ignore',
        });
    });

    it('accepts a process that has already ended', async () => {
        setPlatform('linux');
        const { stopProcessTree } = await import('./processTree');

        expect(() => stopProcessTree(unusedPid)).not.toThrow();
    });
});
