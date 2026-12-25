import { spawnSync } from 'node:child_process';
import { OutputParser } from '../src/Output/OutputParser';
import { TeamcityEvent } from '../src/Output/types';

export const runnerStartedTestIds = (args: string[], cwd: string): string[] => {
    const { stdout } = spawnSync('php', args, { cwd, encoding: 'utf8' });
    const parser = new OutputParser();

    return stdout
        .split(/\r?\n/)
        .map((line) => parser.parse(line))
        .filter((result) => result?.event === TeamcityEvent.testStarted)
        .map((result) => (result as { id: string }).id);
};
