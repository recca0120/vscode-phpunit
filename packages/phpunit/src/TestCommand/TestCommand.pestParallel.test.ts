import { describe, expect, it } from 'vitest';
import { givenCommand } from '../../test-support/testCommand';

const parallelOptions = ['--colors=always', '--log-teamcity=php://stdout', '--no-progress'];
const usualOptions = ['--colors=always', '--teamcity'];

describe('TestCommand with Pest --parallel', () => {
    it.each([['--parallel'], ['-p']])('makes Pest print the results with %s in args', (option) => {
        const command = givenCommand({ phpunit: 'vendor/bin/pest', args: [option] });

        expect(command.build().args).toEqual(['vendor/bin/pest', option, ...parallelOptions]);
    });

    it('makes Pest print the results with --parallel in the command', () => {
        const command = givenCommand({
            command: `docker compose exec app vendor/bin/pest --parallel \${phpunitargs}`,
        });

        expect(command.build()).toMatchObject({
            runtime: 'docker',
            args: ['compose', 'exec', 'app', 'vendor/bin/pest', '--parallel', ...parallelOptions],
        });
    });

    it.each([
        ['Pest without --parallel', { phpunit: 'vendor/bin/pest' }],
        ['ParaTest', { phpunit: 'vendor/bin/paratest' }],
        [
            'Pest in a Docker project chosen with -p',
            {
                phpunit: 'vendor/bin/pest',
                command: `docker compose -p shop exec app \${phpunit} \${phpunitargs}`,
            },
        ],
    ])('leaves %s as it is', (_, settings) => {
        const { args } = givenCommand(settings).build();

        expect(args.slice(-2)).toEqual(usualOptions);
    });

    it('keeps a TeamCity log file that the user asked for', () => {
        const command = givenCommand({
            phpunit: 'vendor/bin/pest',
            args: ['--parallel', '--log-teamcity=build/teamcity.txt'],
        });

        expect(command.build().args).toEqual([
            'vendor/bin/pest',
            '--parallel',
            '--log-teamcity=build/teamcity.txt',
            ...usualOptions,
        ]);
    });
});
