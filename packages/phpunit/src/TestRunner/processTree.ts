import { execFileSync } from 'node:child_process';

export const canStopGroup = process.platform !== 'win32';

export function stopProcessTree(pid: number): void {
    try {
        if (canStopGroup) {
            process.kill(-pid, 'SIGTERM');
            return;
        }

        execFileSync('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore' });
    } catch {
        return;
    }
}
