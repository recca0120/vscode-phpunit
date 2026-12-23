import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Configuration } from '../Configuration';
import { Mode } from './Option/Xdebug';
import { TestCommand } from './TestCommand';

describe('TestCommand coverage in a folder with a space in its name', () => {
    let cwd: string;

    beforeEach(async () => {
        cwd = await mkdtemp(join(tmpdir(), 'my project-'));
    });
    afterEach(async () => rm(cwd, { recursive: true, force: true }));

    const givenCoverageCommand = async (settings: Record<string, unknown> = {}) => {
        const configuration = new Configuration({
            php: 'php',
            phpunit: 'vendor/bin/phpunit',
            ...settings,
        });
        const command = await TestCommand.create(configuration, {
            cwd,
            folder: cwd,
            mode: Mode.coverage,
        });

        return (await command.forTests())[0];
    };

    it('passes the clover file as one argument', async () => {
        const command = await givenCoverageCommand();

        expect(command.build().args.slice(-2)).toEqual(['--coverage-clover', command.cloverFile()]);
    });

    it.each([
        [
            'with the command template',
            `docker exec app sh -c "\${php} \${phpargs} \${phpunit} \${phpunitargs}"`,
        ],
        ['without the command template', 'docker exec app sh -c'],
    ])('quotes the clover file inside sh -c %s', async (_, template) => {
        const command = await givenCoverageCommand({
            command: template,
            paths: { [cwd]: '/my app' },
        });

        const { args } = command.build();

        expect(args[args.length - 1]).toMatch(
            / --coverage-clover '\/my app\/\.phpunit\.cache\/coverage-[0-9a-f]+-0\.xml'$/,
        );
    });
});
