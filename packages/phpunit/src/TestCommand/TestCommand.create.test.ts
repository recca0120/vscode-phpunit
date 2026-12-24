import { describe, expect, it } from 'vitest';
import { phpUnitProject } from '../../test-support/fixtures';
import { Configuration } from '../Configuration';
import { Mode } from './Option/Xdebug';
import { TestCommand } from './TestCommand';

const givenInputs = (inputs: { mode?: Mode; launch?: { port?: number } } = {}) => ({
    cwd: phpUnitProject(''),
    folder: phpUnitProject(''),
    ...inputs,
});

const givenConfiguration = (settings: Record<string, unknown> = {}) =>
    new Configuration({ php: 'php', phpunit: 'vendor/bin/phpunit', ...settings });

describe('TestCommand.create', () => {
    it('maps the local paths of the command with the paths setting', async () => {
        const configuration = givenConfiguration({ paths: { [phpUnitProject('')]: '/var/www' } });

        const command = await TestCommand.create(configuration, givenInputs());

        expect(command.withArguments(phpUnitProject('tests/FooTest.php')).build().args).toContain(
            '/var/www/tests/FooTest.php',
        );
    });

    it('starts Xdebug in debug mode on the port of the launch configuration', async () => {
        const command = await TestCommand.create(
            givenConfiguration(),
            givenInputs({ mode: Mode.debug, launch: { port: 9333 } }),
        );

        expect(command.build().args).toEqual(
            expect.arrayContaining(['-dxdebug.mode=debug', '-dxdebug.client_port=9333']),
        );
    });

    it('starts Xdebug in coverage mode', async () => {
        const command = await TestCommand.create(
            givenConfiguration(),
            givenInputs({ mode: Mode.coverage }),
        );

        expect(command.build().args).toContain('-dxdebug.mode=coverage');
    });

    it('leaves Xdebug out without a mode', async () => {
        const command = await TestCommand.create(givenConfiguration(), givenInputs());

        expect(command.build().args.filter((arg) => arg.startsWith('-dxdebug'))).toEqual([]);
    });

    it('reads relative paths from the workspace folder when phpunit.xml is in a subfolder', async () => {
        const command = await TestCommand.create(
            givenConfiguration({
                phpunit: 'phpunit-stub/composer.json',
                args: ['-c', 'phpunit-stub/phpunit.xml'],
            }),
            { cwd: phpUnitProject(''), folder: phpUnitProject('..') },
        );

        expect(command.build().args).toEqual(
            expect.arrayContaining([
                phpUnitProject('composer.json'),
                `--configuration=${phpUnitProject('phpunit.xml')}`,
            ]),
        );
    });

    it('keeps relative paths for a command that runs in a container', async () => {
        const command = await TestCommand.create(
            givenConfiguration({
                command: 'docker exec app',
                args: ['-c', 'phpunit-stub/phpunit.xml'],
            }),
            { cwd: phpUnitProject(''), folder: phpUnitProject('..') },
        );

        expect(command.build().args).toContain('--configuration=phpunit-stub/phpunit.xml');
    });
});
