import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { detectPestStubs, detectPhpUnitStubs } from '../../test-support/stubs';
import { StartupProblem } from './StartupProblem';

const outputOf = (cwd: string, args: string[]) => {
    const { stdout, stderr } = spawnSync('php', args, { cwd, encoding: 'utf8' });
    return `${stdout}${stderr}`;
};

const nodeStack = '\n    at ChildProcess._handle.onexit (node:internal/child_process:286:19)';

describe('StartupProblem', () => {
    it.each([
        ['Node', `Error: spawn nophp ENOENT${nodeStack}`],
        ['bash', 'sh: nophp: command not found\n'],
        ['bash with a line number', 'bash: line 1: nophp: command not found\n'],
        ['dash', '/bin/sh: 1: nophp: not found\n'],
        ['BusyBox', 'sh: line 0: nophp: not found\n'],
        ['zsh', 'zsh:1: command not found: nophp\n'],
        [
            'cmd.exe',
            '\'"nophp"\' is not recognized as an internal or external command,\r\noperable program or batch file.\r\n',
        ],
        [
            'Docker',
            'OCI runtime exec failed: exec failed: unable to start container process: exec: "nophp": executable file not found in $PATH\n',
        ],
    ])('reads the missing command from %s', (_, output) => {
        expect(StartupProblem.from(output)).toEqual({ kind: 'commandNotFound', subject: 'nophp' });
    });

    it.each([
        ['PHP', 'Could not open input file: vendor/bin/phpunit\n'],
        ['bash', 'sh: vendor/bin/phpunit: No such file or directory\n'],
        [
            'Docker',
            'OCI runtime exec failed: exec failed: unable to start container process: exec: "vendor/bin/phpunit": stat vendor/bin/phpunit: no such file or directory\n',
        ],
    ])('reads the missing test runner from %s', (_, output) => {
        expect(StartupProblem.from(output)).toEqual({
            kind: 'testRunnerNotFound',
            subject: 'vendor/bin/phpunit',
        });
    });

    it.each([
        ['Docker Compose', 'service "app" is not running\n', 'app'],
        [
            'Docker',
            'Error response from daemon: container 5a4dbe7b9700e06c30b09aef8b052adf006f7f278deb5753b6180b5bdcc01915 is not running\n',
            '5a4dbe7b9700',
        ],
        [
            'Docker without that container',
            'Error response from daemon: No such container: my-app\n',
            'my-app',
        ],
    ])('reads the container that is not running from %s', (_, output, subject) => {
        expect(StartupProblem.from(output)).toEqual({ kind: 'containerNotRunning', subject });
    });

    it.each([
        [
            'unix:///nope/docker.sock',
            'failed to connect to the docker API at unix:///nope/docker.sock; check if the path is correct and if the daemon is running: dial unix /nope/docker.sock: connect: no such file or directory\n',
        ],
        [
            'tcp://127.0.0.1:1',
            'Cannot connect to the Docker daemon at tcp://127.0.0.1:1. Is the docker daemon running?\n',
        ],
    ])('reads that Docker is not running at %s', (subject, output) => {
        expect(StartupProblem.from(output)).toEqual({ kind: 'dockerNotRunning', subject });
    });

    it('reads the missing working directory from Docker', () => {
        expect(
            StartupProblem.from(
                'OCI runtime exec failed: exec failed: unable to start container process: chdir to cwd ("/app/tst") set in config.json failed: no such file or directory\n',
            ),
        ).toEqual({ kind: 'pathNotFound', subject: '/app/tst' });
    });

    describe.each(detectPhpUnitStubs())('PHPUnit $phpUnitVersion', ({ root, binary, args }) => {
        it('reads the missing test file', () => {
            const subject = '/not-mounted/tests/ATest.php';
            const output = outputOf(root, [binary, ...args, subject, '--teamcity']);

            expect(StartupProblem.from(output)).toEqual({ kind: 'pathNotFound', subject });
        });

        it('reads the missing configuration file', () => {
            const subject = '/not-mounted/phpunit.xml';
            const output = outputOf(root, [binary, `--configuration=${subject}`, '--teamcity']);

            expect(StartupProblem.from(output)).toEqual({ kind: 'pathNotFound', subject });
        });
    });

    describe.each(detectPestStubs())('Pest $pestVersion', ({ root, binary }) => {
        it('reads the missing configuration file', () => {
            const subject = '/not-mounted/phpunit.xml';
            const output = outputOf(root, [
                binary,
                '--test-directory=../tests',
                `--configuration=${subject}`,
                '--teamcity',
            ]);

            expect(StartupProblem.from(output)).toEqual({ kind: 'pathNotFound', subject });
        });
    });

    it.each([
        ['an unknown error', 'PHP Fatal error:  Uncaught Error: boom in tests/bootstrap.php:3'],
        [
            'a command missing in the bootstrap file, before another error',
            'sh: git: command not found\nPHP Fatal error:  Uncaught Error: boom in tests/bootstrap.php:3',
        ],
    ])('finds no problem in %s', (_, output) => {
        expect(StartupProblem.from(output)).toBeUndefined();
    });
});
