import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { givenCommand } from '../../test-support/testCommand';

const sshThatRunsTheCommandHere = `#!/bin/sh
while [ $# -gt 0 ]; do
    case "$1" in
        -i) echo "key $2"; shift 2 ;;
        -o|-p) shift 2 ;;
        user@host) shift ;;
        *) break ;;
    esac
done
exec sh -c "$*"
`;
const sshpass = '#!/bin/sh\nshift 2\nexec "$@"\n';
const phpunit = 'console.log(JSON.stringify([process.cwd(), ...process.argv.slice(2)]));';
const template = `\${php} \${phpunit} \${phpunitargs}`;

describe.skipIf(process.platform === 'win32')('TestCommand through ssh', { timeout: 20000 }, () => {
    let root: string;
    let bin: string;

    beforeAll(async () => {
        root = await realpath(await mkdtemp(join(tmpdir(), 'phpunit-ssh-')));
        bin = join(root, 'bin');
        await mkdir(bin);
        await writeFile(join(bin, 'ssh'), sshThatRunsTheCommandHere, { mode: 0o755 });
        await writeFile(join(bin, 'sshpass'), sshpass, { mode: 0o755 });
    });
    afterAll(async () => rm(root, { recursive: true, force: true }));

    const givenFolder = async (name: string) => {
        const folder = join(root, name);
        await mkdir(folder, { recursive: true });
        await writeFile(join(folder, 'phpunit.js'), phpunit);

        return folder;
    };

    const run = (command: string, folder: string, filter = '(a|b)') => {
        const { runtime, args, options } = givenCommand(
            {
                command: command.replace('/usr/bin', bin),
                php: 'node',
                phpunit: 'phpunit.js',
                environment: { PATH: `${bin}${delimiter}${process.env.PATH}` },
            },
            folder,
        )
            .withArguments(`--filter="${filter}"`)
            .build();
        const { stdout, stderr } = spawnSync(runtime, args, { ...options, encoding: 'utf8' });

        return { lines: stdout.trim().split('\n'), stderr };
    };

    const received = (folder: string, filter = '(a|b)') =>
        JSON.stringify([folder, `--filter=${filter}`, '--colors=always', '--teamcity']);

    describe.each([
        ['ssh', 'ssh user@host', []],
        ['the path of ssh', '/usr/bin/ssh user@host', []],
        ['sshpass', 'sshpass -p secret /usr/bin/ssh user@host', []],
        ['ssh with options', 'ssh -p 2222 user@host -o StrictHostKeyChecking=no', []],
        ['a shell operator before ssh', 'echo ready && ssh user@host', ['ready']],
    ])('started with %s', (_, ssh, printed) => {
        it.each([
            ['in double quotes', `"cd \${workspaceFolder}; ${template}"`],
            ['in single quotes', `'cd \${workspaceFolder}; ${template}'`],
            ['with quotes around the folder', `"cd '\${workspaceFolder}'; ${template}"`],
            ['without quotes', template],
        ])('passes the arguments on to a command %s', async (_name, command) => {
            const folder = await givenFolder('project');

            expect(run(`${ssh} ${command}`, folder)).toEqual({
                lines: [...printed, received(folder)],
                stderr: '',
            });
        });

        it.each([
            ['a space', 'my project'],
            ['a semicolon', 'a;echo injected'],
            ['commands', 'a$(echo injected)`echo injected`'],
            ['an apostrophe', "it's"],
        ])('enters a folder with %s in its name', async (_name, name) => {
            const folder = await givenFolder(name);
            const expected = { lines: [...printed, received(folder)], stderr: '' };

            expect(run(`${ssh} "cd \${workspaceFolder}; ${template}"`, folder)).toEqual(expected);
            expect(run(`${ssh} "cd '\${workspaceFolder}'; ${template}"`, folder)).toEqual(expected);
            expect(run(`${ssh} 'cd "\${workspaceFolder}"; ${template}'`, folder)).toEqual(expected);
            expect(
                run(`${ssh} "true 'a' \\\\b; cd \${workspaceFolder}; ${template}"`, folder),
            ).toEqual(expected);
        });

        it('does not run a command in a test name with an apostrophe', async () => {
            const folder = await givenFolder('project');
            const filter = "it's $(echo injected) `echo injected` $HOME";

            expect(run(`${ssh} "${template}"`, folder, filter)).toEqual({
                lines: [...printed, received(folder, filter)],
                stderr: '',
            });
        });
    });

    it.each([
        ['ssh', 'ssh', []],
        ['a shell operator before ssh', 'echo ready && ssh', ['ready']],
    ])('gives %s a key in a folder with a space in its name', async (_, ssh, printed) => {
        const folder = await givenFolder('my project');

        expect(run(`${ssh} -i \${workspaceFolder}/key user@host "${template}"`, folder)).toEqual({
            lines: [...printed, `key ${folder}/key`, received(folder)],
            stderr: '',
        });
    });

    it.each([
        ['double quotes', `FOLDER="\${workspaceFolder}"`],
        ['single quotes', `FOLDER='\${workspaceFolder}'`],
        ['no quotes', `FOLDER=\${workspaceFolder}`],
    ])('passes a folder in %s in the middle of a word on as text', async (_, word) => {
        const folder = await givenFolder("it's $(echo injected);echo injected");

        expect(run(`ssh user@host printf '%s,' ${word} \${php}`, folder)).toEqual({
            lines: [`FOLDER=${folder},node,`],
            stderr: '',
        });
    });

    it.each([['-lbob'], ['-lapp'], ['-p2222'], ['-tt'], ['-vp 2222']])(
        'finds the host after the option %s',
        async (option) => {
            const folder = await givenFolder('my project');
            const { args } = givenCommand(
                { command: `ssh ${option} user@host \${workspaceFolder} \${php}` },
                folder,
            ).build();

            expect(args).toContain(`'${folder}'`);
        },
    );

    it('adds the command template for the other side to the path of ssh', async () => {
        const folder = await givenFolder('project');

        expect(run('/usr/bin/ssh user@host true;', folder)).toEqual({
            lines: [received(folder)],
            stderr: '',
        });
    });
});
