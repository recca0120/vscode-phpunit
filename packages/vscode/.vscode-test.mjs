import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { platform, tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { defineConfig } from '@vscode/test-cli';

const fixturesPath = resolve(import.meta.dirname, '../phpunit/tests/fixtures');
const mochaOpts = { ui: 'tdd', timeout: 30_000 };

const e2eBase = join(
    platform() === 'darwin' ? (process.env.RUNNER_TEMP ?? '/tmp') : tmpdir(),
    'vsc-e2e',
);

function userDataDirArgs(label) {
    return ['--user-data-dir', join(e2eBase, label)];
}

function installedExtensionsUserDataDirArgs(label) {
    const installed = resolve(import.meta.dirname, '.vscode-test/user-data');
    const link = join(e2eBase, label);
    mkdirSync(installed, { recursive: true });
    mkdirSync(e2eBase, { recursive: true });
    rmSync(link, { recursive: true, force: true });
    symlinkSync(installed, link, 'junction');

    return ['--user-data-dir', link];
}

function temporaryWorkspace(source) {
    const workspace = JSON.parse(readFileSync(source, 'utf8'));
    workspace.folders = workspace.folders.map((folder) => ({
        ...folder,
        path: resolve(dirname(source), folder.path),
    }));
    const directory = join(e2eBase, 'workspaces', basename(source, '.code-workspace'));
    rmSync(directory, { recursive: true, force: true });
    mkdirSync(directory, { recursive: true });
    const target = join(directory, basename(source));
    writeFileSync(target, JSON.stringify(workspace, null, 4));

    return target;
}

function isPhp85() {
    try {
        execSync('php -r "exit(PHP_VERSION_ID >= 80500 ? 0 : 1);"');
        return true;
    } catch {
        return false;
    }
}

function detectPhpUnitStubs() {
    const versions = [9, 10, 11, 12, 13];
    const root = join(fixturesPath, 'phpunit-stub');

    return versions.flatMap((v) => {
        const binary = `v${v}/vendor/bin/phpunit`;
        try {
            execSync(`php ${binary} --version`, { cwd: root, timeout: 10000 });
            return [
                {
                    name: `v${v}`,
                    type: 'phpunit',
                    binary,
                    args: ['-c', join(root, `v${v}/phpunit.xml`)],
                    launchArgs: [root],
                },
            ];
        } catch {
            return [];
        }
    });
}

function detectPestStubs() {
    const versions = [2, 3, 4, 5];
    const root = join(fixturesPath, 'pest-stub');

    return versions.flatMap((v) => {
        const binary = `v${v}/vendor/bin/pest`;
        try {
            execSync(`php ${binary} --version --test-directory=../tests`, {
                cwd: root,
                timeout: 10000,
            });
            return [
                {
                    name: `v${v}`,
                    type: 'pest',
                    binary,
                    args: ['-c', join(root, `v${v}/phpunit.xml`), '--test-directory=../tests'],
                    launchArgs: [root],
                },
            ];
        } catch {
            return [];
        }
    });
}

function detectPestV1Stub() {
    const php = process.env.PEST_V1_PHP ?? 'php';
    const root = join(fixturesPath, 'pest-v1-stub');
    try {
        execSync(`${php} -r "exit(PHP_VERSION_ID < 80400 ? 0 : 1);"`);
        execSync(`${php} vendor/bin/pest --version`, { cwd: root, timeout: 10000 });
        return { php, root };
    } catch {
        return undefined;
    }
}

function watchingWorkspace(name, files) {
    const root = join(e2eBase, 'workspaces', name);
    rmSync(root, { recursive: true, force: true });
    mkdirSync(root, { recursive: true });
    for (const [file, content] of Object.entries(files)) {
        mkdirSync(dirname(join(root, file)), { recursive: true });
        writeFileSync(join(root, file), content);
    }

    return realpathSync(root);
}

const testsuite = (directory) => `<?xml version="1.0" encoding="UTF-8"?>
<phpunit>
    <testsuites>
        <testsuite name="default">
            <directory>${directory}</directory>
        </testsuite>
    </testsuites>
</phpunit>
`;

const testCase = (name) => `<?php

use PHPUnit\\Framework\\TestCase;

class ${name} extends TestCase
{
    public function test_it_works(): void
    {
        $this->assertTrue(true);
    }
}
`;

const phpUnitStubs = detectPhpUnitStubs();
const pestStubs = detectPestStubs();

const configs = [];

if (phpUnitStubs.length > 0) {
    const stub = phpUnitStubs.at(-1);
    configs.push({
        label: `phpunit:${stub.name}`,
        files: 'out/tests/suite/**/*.test.js',
        mocha: mochaOpts,
        launchArgs: [
            ...stub.launchArgs,
            '--disable-extensions',
            ...userDataDirArgs(`phpunit-${stub.name}`),
        ],
        env: {
            STUB_TYPE: stub.type,
            STUB_VERSION: stub.name,
            STUB_BINARY: stub.binary,
            STUB_ARGS: JSON.stringify(stub.args),
        },
    });
}

if (pestStubs.length > 0) {
    const stub = pestStubs.at(-1);
    configs.push({
        label: `pest:${stub.name}`,
        files: 'out/tests/suite/**/*.test.js',
        mocha: mochaOpts,
        launchArgs: [
            ...stub.launchArgs,
            '--disable-extensions',
            ...userDataDirArgs(`pest-${stub.name}`),
        ],
        env: {
            STUB_TYPE: stub.type,
            STUB_VERSION: stub.name,
            STUB_BINARY: stub.binary,
            STUB_ARGS: JSON.stringify(stub.args),
        },
    });
}

if (phpUnitStubs.length > 0 && pestStubs.length > 0) {
    const phpUnit = phpUnitStubs.at(-1);
    const pest = pestStubs.at(-1);
    const workspacePath = join(fixturesPath, 'workspaces/multi-workspace.code-workspace');

    configs.push({
        label: 'multi-workspace',
        files: 'out/tests/suite-multi/**/*.test.js',
        mocha: mochaOpts,
        launchArgs: [workspacePath, '--disable-extensions', ...userDataDirArgs('multi-workspace')],
        env: {
            PHPUNIT_STUB_VERSION: phpUnit.name,
            PHPUNIT_STUB_BINARY: phpUnit.binary,
            PHPUNIT_STUB_ARGS: JSON.stringify(phpUnit.args),
            PEST_STUB_VERSION: pest.name,
            PEST_STUB_BINARY: pest.binary,
            PEST_STUB_ARGS: JSON.stringify(pest.args),
        },
    });
}

if (phpUnitStubs.length > 0) {
    const stub = phpUnitStubs.at(-1);
    const root = join(fixturesPath, 'phpunit-regressions');
    for (const runner of ['phpunit', 'paratest']) {
        configs.push({
            label: `regressions:${runner}`,
            files: 'out/tests/suite-regressions/**/*.test.js',
            mocha: mochaOpts,
            launchArgs: [root, '--disable-extensions', ...userDataDirArgs(`regressions-${runner}`)],
            env: {
                STUB_TYPE: runner,
                STUB_VERSION: stub.name,
                STUB_BINARY: `../phpunit-stub/${stub.name}/vendor/bin/${runner}`,
                STUB_ARGS: JSON.stringify(['-c', join(root, 'regressions/phpunit.xml')]),
                EXPECTED_TEST_COUNT: '14',
            },
        });
    }
}

if (phpUnitStubs.length > 0) {
    const stub = phpUnitStubs.at(-1);
    const root = join(fixturesPath, 'phpunit-regressions');
    configs.push({
        label: 'results',
        files: 'out/tests/suite-results/**/*.test.js',
        mocha: mochaOpts,
        launchArgs: [root, '--disable-extensions', ...userDataDirArgs('results')],
        env: {
            STUB_BINARY: `../phpunit-stub/${stub.binary}`,
            RUNS_CLOSURES_IN_ATTRIBUTES: String(stub.name === 'v13' && isPhp85()),
        },
    });
}

if (pestStubs.length > 0) {
    const stub = pestStubs.at(-1);
    const root = join(fixturesPath, 'pest-stub');
    configs.push({
        label: 'regressions:pest',
        files: 'out/tests/suite-regressions/**/*.test.js',
        mocha: mochaOpts,
        launchArgs: [root, '--disable-extensions', ...userDataDirArgs('regressions-pest')],
        env: {
            STUB_TYPE: 'pest',
            STUB_VERSION: stub.name,
            STUB_BINARY: stub.binary,
            STUB_ARGS: JSON.stringify([
                '-c',
                join(root, `${stub.name}/phpunit.regressions.xml`),
                '--test-directory=../tests',
            ]),
            EXPECTED_TEST_COUNT: '1',
        },
    });
}

if (phpUnitStubs.length > 0) {
    const stub = phpUnitStubs.at(-1);
    const phpunit = join(fixturesPath, 'phpunit-stub', stub.binary);
    const root = watchingWorkspace('delete-configuration', {
        'phpunit.xml': testsuite('a'),
        'a/ATest.php': testCase('ATest'),
        'b/BTest.php': testCase('BTest'),
        '.vscode/settings.json': JSON.stringify({ 'phpunit.phpunit': phpunit }),
    });
    configs.push({
        label: 'watching:delete-configuration',
        files: 'out/tests/suite-watching/deleteConfiguration.test.js',
        mocha: mochaOpts,
        launchArgs: [root, '--disable-extensions', ...userDataDirArgs('delete-configuration')],
    });
}

if (phpUnitStubs.length > 0) {
    const stub = phpUnitStubs.at(-1);
    const phpunit = join(fixturesPath, 'phpunit-stub', stub.binary);
    const root = watchingWorkspace('create-during-continuous-run', {
        'phpunit.xml': testsuite('tests'),
        'tests/ATest.php': testCase('ATest'),
        '.vscode/settings.json': JSON.stringify({ 'phpunit.phpunit': phpunit }),
    });
    configs.push({
        label: 'watching:create-during-continuous-run',
        files: 'out/tests/suite-watching/createDuringContinuousRun.test.js',
        mocha: mochaOpts,
        launchArgs: [
            root,
            '--disable-extensions',
            ...userDataDirArgs('create-during-continuous-run'),
        ],
    });
}

if (phpUnitStubs.length > 0) {
    const stub = phpUnitStubs.at(-1);
    const phpunit = join(fixturesPath, 'phpunit-stub', stub.binary);
    const root = watchingWorkspace('change-during-continuous-run', {
        'phpunit.xml': testsuite('tests'),
        'tests/ATest.php': testCase('ATest'),
        '.vscode/settings.json': JSON.stringify({ 'phpunit.phpunit': phpunit }),
    });
    configs.push({
        label: 'watching:change-during-continuous-run',
        files: 'out/tests/suite-watching/changeDuringContinuousRun.test.js',
        mocha: mochaOpts,
        launchArgs: [
            root,
            '--disable-extensions',
            ...userDataDirArgs('change-during-continuous-run'),
        ],
    });
}

if (phpUnitStubs.length > 0) {
    const stub = phpUnitStubs.at(-1);
    const phpunit = join(fixturesPath, 'phpunit-stub', stub.binary);
    const root = watchingWorkspace('composer-update', {
        'phpunit.xml': testsuite('tests'),
        'composer.json': '{"name":"vendor/project"}',
        'composer.lock': '{}',
        'tests/ATest.php': testCase('ATest'),
        '.vscode/settings.json': JSON.stringify({ 'phpunit.phpunit': phpunit }),
    });
    configs.push({
        label: 'watching:composer-update',
        files: 'out/tests/suite-watching/composerUpdate.test.js',
        mocha: mochaOpts,
        launchArgs: [root, '--disable-extensions', ...userDataDirArgs('composer-update')],
    });
}

if (phpUnitStubs.length > 0) {
    const stub = phpUnitStubs.at(-1);
    const phpunit = join(fixturesPath, 'phpunit-stub', stub.binary);
    const root = watchingWorkspace('move-test-file', {
        'phpunit.xml': testsuite('tests'),
        'tests/ATest.php': testCase('ATest'),
        'tests/Unit/BTest.php': testCase('BTest'),
        '.vscode/settings.json': JSON.stringify({ 'phpunit.phpunit': phpunit }),
    });
    configs.push({
        label: 'watching:move-test-file',
        files: 'out/tests/suite-watching/moveTestFile.test.js',
        mocha: mochaOpts,
        launchArgs: [root, '--disable-extensions', ...userDataDirArgs('move-test-file')],
    });
}

if (phpUnitStubs.length > 0) {
    const stub = phpUnitStubs.at(-1);
    const phpunit = join(fixturesPath, 'phpunit-stub', stub.binary);
    const root = watchingWorkspace('edit-test-file', {
        'phpunit.xml': testsuite('tests'),
        'tests/ATest.php': testCase('ATest'),
        '.vscode/settings.json': JSON.stringify({ 'phpunit.phpunit': phpunit }),
    });
    configs.push({
        label: 'watching:edit-test-file',
        files: 'out/tests/suite-watching/editTestFile.test.js',
        mocha: mochaOpts,
        launchArgs: [root, '--disable-extensions', ...userDataDirArgs('edit-test-file')],
    });
}

if (phpUnitStubs.length > 0) {
    const stub = phpUnitStubs.at(-1);
    const phpunit = join(fixturesPath, 'phpunit-stub', stub.binary);
    const root = watchingWorkspace('autoloaded-files', {
        'phpunit.xml': testsuite('tests'),
        'composer.json': JSON.stringify({ autoload: { 'psr-4': { 'App\\': 'src/' } } }),
        'src/Rows.php': `<?php

namespace App;

class Rows
{
    public static function rows(): array
    {
        return ['first' => [1]];
    }
}
`,
        'src/BaseCase.php': `<?php

namespace App;

abstract class BaseCase extends \\PHPUnit\\Framework\\TestCase
{
    public function test_base(): void
    {
        $this->assertTrue(true);
    }
}
`,
        'tests/ChildTest.php': `<?php

use PHPUnit\\Framework\\Attributes\\DataProviderExternal;

class ChildTest extends \\App\\BaseCase
{
    #[DataProviderExternal(\\App\\Rows::class, 'rows')]
    public function test_rows(int $number): void
    {
        $this->assertSame(1, $number);
    }
}
`,
        '.vscode/settings.json': JSON.stringify({ 'phpunit.phpunit': phpunit }),
    });
    configs.push({
        label: 'watching:autoloaded-files',
        files: 'out/tests/suite-watching/autoloadedFiles.test.js',
        mocha: mochaOpts,
        launchArgs: [root, '--disable-extensions', ...userDataDirArgs('autoloaded-files')],
    });
}

if (phpUnitStubs.length > 0) {
    const stub = phpUnitStubs.at(-1);
    const phpunit = join(fixturesPath, 'phpunit-stub', stub.binary);
    const scenarios = [
        {
            name: 'relative',
            folder: '',
            file: 'phpunit.custom.xml',
            arg: () => 'phpunit.custom.xml',
        },
        {
            name: 'absolute',
            folder: '',
            file: 'phpunit.custom.xml',
            arg: (root) => join(root, 'phpunit.custom.xml'),
        },
        {
            name: 'workspace-folder',
            folder: '',
            file: 'phpunit.custom.xml',
            arg: () => `\${workspaceFolder}/phpunit.custom.xml`,
        },
        { name: 'parent', folder: 'proj', file: 'phpunit.xml', arg: () => '../phpunit.xml' },
    ];
    for (const { name, folder, file, arg } of scenarios) {
        const prefix = folder ? `${folder}/` : '';
        const root = watchingWorkspace(`change-configuration-${name}`, {
            [file]: testsuite(`${prefix}a`),
            [`${prefix}a/ATest.php`]: testCase('ATest'),
            [`${prefix}b/BTest.php`]: testCase('BTest'),
        });
        const folderRoot = join(root, folder);
        mkdirSync(join(folderRoot, '.vscode'), { recursive: true });
        writeFileSync(
            join(folderRoot, '.vscode/settings.json'),
            JSON.stringify({ 'phpunit.phpunit': phpunit, 'phpunit.args': ['-c', arg(folderRoot)] }),
        );
        configs.push({
            label: `watching:change-configuration-${name}`,
            files: 'out/tests/suite-watching/changeConfiguration.test.js',
            mocha: mochaOpts,
            launchArgs: [
                folderRoot,
                '--disable-extensions',
                ...userDataDirArgs(`change-configuration-${name}`),
            ],
            env: {
                CONFIGURATION_SCENARIO: name,
                CONFIGURATION_FILE: folder ? `../${file}` : file,
                CONFIGURATION_NEW_DIRECTORY: `${prefix}b`,
            },
        });
    }
}

for (const stub of pestStubs) {
    const root = join(fixturesPath, 'pest-dataset-ids');
    configs.push({
        label: `pest:data-set-parents-${stub.name}`,
        files: 'out/tests/suite-pest-parents/**/*.test.js',
        mocha: mochaOpts,
        launchArgs: [
            root,
            '--disable-extensions',
            ...userDataDirArgs(`pest-data-set-parents-${stub.name}`),
        ],
        env: {
            STUB_VERSION: stub.name,
            STUB_BINARY: `../pest-stub/${stub.binary}`,
            STUB_ARGS: JSON.stringify([
                '-c',
                join(root, 'phpunit.xml'),
                '--test-directory=../../pest-dataset-ids/tests',
            ]),
        },
    });
}

const pestV1Stub = detectPestV1Stub();
if (pestV1Stub) {
    configs.push({
        label: 'pest:v1',
        files: 'out/tests/suite-pest-v1/**/*.test.js',
        mocha: mochaOpts,
        launchArgs: [pestV1Stub.root, '--disable-extensions', ...userDataDirArgs('pest-v1')],
        env: { PEST_V1_PHP: pestV1Stub.php },
    });
}

if (pestStubs.length > 0) {
    const stub = pestStubs.at(-1);
    const root = join(fixturesPath, 'pest-title-symbols');
    configs.push({
        label: 'pest:title-symbols',
        files: 'out/tests/suite-pest-titles/**/*.test.js',
        mocha: mochaOpts,
        launchArgs: [root, '--disable-extensions', ...userDataDirArgs('pest-title-symbols')],
        env: {
            STUB_BINARY: `../pest-stub/${stub.binary}`,
            STUB_ARGS: JSON.stringify([
                '-c',
                join(root, 'phpunit.xml'),
                '--test-directory=../../pest-title-symbols/tests',
            ]),
        },
    });
}

configs.push({
    label: 'server',
    files: 'out/tests/suite-server/**/*.test.js',
    mocha: mochaOpts,
    launchArgs: [
        join(fixturesPath, 'phpunit-stub'),
        '--disable-extensions',
        ...userDataDirArgs('server'),
    ],
});

configs.push({
    label: 'server:run',
    files: 'out/tests/suite-server-run/**/*.test.js',
    mocha: mochaOpts,
    launchArgs: [
        watchingWorkspace('server-run', {
            'phpunit.xml': testsuite('tests'),
            'composer.json': JSON.stringify({ 'require-dev': { 'pestphp/pest': '*' } }),
            'tests/ATest.php': testCase('ATest'),
            'vendor/bin/pest': `<?php
$names = array_values(preg_grep('/^ELECTRON_/', array_keys(getenv())));
file_put_contents('environment.json', json_encode($names));
`,
        }),
        '--disable-extensions',
        ...userDataDirArgs('server-run'),
    ],
});

configs.push({
    label: 'server:damaged-output',
    files: 'out/tests/suite-server-damaged-output/**/*.test.js',
    mocha: mochaOpts,
    launchArgs: [
        watchingWorkspace('server-damaged-output', {
            'phpunit.xml': testsuite('tests'),
            'tests/ATest.php': testCase('ATest'),
            'vendor/bin/phpunit': `<?php
$location = 'php_qn://' . getcwd() . '/tests/ATest.php::\\\\ATest::test_it_works';
echo "##teamcity[testFailed name='printed' details='' flowId='1']\\n";
flush();
usleep(300000);
echo "##teamcity[testStarted name='test_it_works' locationHint='$location' flowId='1']\\n";
echo "##teamcity[testFinished name='test_it_works' duration='1' flowId='1']\\n";
`,
        }),
        '--disable-extensions',
        ...userDataDirArgs('server-damaged-output'),
    ],
});

configs.push({
    label: 'server:project-folder',
    files: 'out/tests/suite-server-project-folder/**/*.test.js',
    mocha: mochaOpts,
    launchArgs: [
        watchingWorkspace('server-project-folder', {
            'phpunit.xml': testsuite('tests'),
            'tests/ATest.php': testCase('ATest'),
        }),
        '--disable-extensions',
        ...userDataDirArgs('server-project-folder'),
    ],
});

if (process.env.E2E_DOCKER_IMAGE && phpUnitStubs.length > 0) {
    const stub = phpUnitStubs.at(-1);
    const container = 'vscode-phpunit-e2e';
    const root = watchingWorkspace('docker', {
        'phpunit.xml': testsuite('tests').replace(
            '</phpunit>',
            '    <source><include><directory suffix=".php">src</directory></include></source>\n</phpunit>',
        ),
        'vendor/.gitkeep': '',
        'src/Calculator.php': `<?php

class Calculator
{
    public function add(int $a, int $b): int
    {
        return $a + $b;
    }

    public function subtract(int $a, int $b): int
    {
        return $a - $b;
    }
}
`,
        'tests/CalculatorTest.php': `<?php

use PHPUnit\\Framework\\TestCase;

require_once __DIR__ . '/../src/Calculator.php';

class CalculatorTest extends TestCase
{
    public function test_adds(): void
    {
        $this->assertSame(3, (new Calculator())->add(1, 2));
    }

    public function test_fails(): void
    {
        $this->assertSame(3, (new Calculator())->add(1, 1));
    }
}
`,
        'tests/WaitingTest.php': `<?php

use PHPUnit\\Framework\\TestCase;

class WaitingTest extends TestCase
{
    public function test_waits(): void
    {
        while (file_exists(__DIR__ . '/../wait')) {
            usleep(100000);
            clearstatcache();
        }
        $this->assertTrue(true);
    }
}
`,
        '.vscode/settings.json': JSON.stringify({
            'phpunit.command': `docker exec ${container} \${php} \${phpargs} \${phpunit} \${phpunitargs}`,
            'phpunit.phpunit': 'vendor/bin/phpunit',
            'phpunit.paths': { [`\${workspaceFolder}`]: '/app' },
        }),
    });
    configs.push({
        label: 'docker',
        files: 'out/tests/suite-docker/**/*.test.js',
        mocha: { ...mochaOpts, timeout: 60_000 },
        launchArgs: [root, '--disable-extensions', ...userDataDirArgs('docker')],
        env: {
            DOCKER_CONTAINER: container,
            DOCKER_VENDOR: join(fixturesPath, 'phpunit-stub', stub.name, 'vendor'),
        },
    });
}

const xdebugPhp = process.env.E2E_XDEBUG_PHP ?? 'php';
const xdebugStub = (() => {
    try {
        if (!/xdebug/i.test(execSync(`${xdebugPhp} -m`, { encoding: 'utf8' }))) {
            return undefined;
        }
    } catch {
        return undefined;
    }
    const root = join(fixturesPath, 'phpunit-stub');
    return [12, 11, 10, 9]
        .map((v) => `v${v}/vendor/bin/phpunit`)
        .find((binary) => {
            try {
                execSync(`${xdebugPhp} ${binary} --version`, { cwd: root, timeout: 10000 });
                return true;
            } catch {
                return false;
            }
        });
})();

if (xdebugStub) {
    const root = watchingWorkspace('debug-multi-root', {
        'a/phpunit.xml': testsuite('tests'),
        'a/tests/ATest.php': testCase('ATest'),
        'b/phpunit.xml': testsuite('tests'),
        'b/tests/BTest.php': testCase('BTest'),
    });
    writeFileSync(
        join(root, 'multi-root.code-workspace'),
        JSON.stringify({
            folders: [{ path: 'a' }, { path: 'b' }],
            settings: {
                'phpunit.php': xdebugPhp,
                'phpunit.phpunit': join(fixturesPath, 'phpunit-stub', xdebugStub),
            },
        }),
    );
    configs.push({
        label: 'debugging:multi-root',
        files: 'out/tests/suite-debugging/**/*.test.js',
        installExtensions: ['xdebug.php-debug'],
        mocha: { ...mochaOpts, timeout: 60_000 },
        launchArgs: [
            join(root, 'multi-root.code-workspace'),
            ...userDataDirArgs('debug-multi-root'),
        ],
    });
}

if (xdebugStub) {
    const coverageSource = xdebugStub.startsWith('v9/')
        ? '<coverage><include><directory suffix=".php">src</directory></include></coverage>'
        : '<source><include><directory suffix=".php">src</directory></include></source>';
    const root = watchingWorkspace('test-explorer', {
        'a/phpunit.xml': testsuite('tests').replace(
            '</phpunit>',
            `    ${coverageSource}\n</phpunit>`,
        ),
        'a/src/Calculator.php': `<?php

class Calculator
{
    public function add(int $a, int $b): int
    {
        return $a + $b;
    }

    public function subtract(int $a, int $b): int
    {
        return $a - $b;
    }
}
`,
        'a/tests/CalculatorTest.php': `<?php

use PHPUnit\\Framework\\TestCase;

require_once __DIR__ . '/../src/Calculator.php';

class CalculatorTest extends TestCase
{
    public function test_adds(): void
    {
        $this->assertSame(3, (new Calculator())->add(1, 2));
    }

    public function test_fails(): void
    {
        $this->assertSame(3, (new Calculator())->add(1, 1));
    }

    public function test_errors(): void
    {
        throw new RuntimeException('boom');
    }
}
`,
        'b/phpunit.xml': testsuite('tests'),
        'b/tests/BTest.php': testCase('BTest'),
    });
    writeFileSync(
        join(root, 'test-explorer.code-workspace'),
        JSON.stringify({
            folders: [{ path: 'a' }, { path: 'b' }],
            settings: {
                'phpunit.php': xdebugPhp,
                'phpunit.phpunit': join(fixturesPath, 'phpunit-stub', xdebugStub),
            },
        }),
    );
    configs.push({
        label: 'test-explorer',
        files: 'out/tests/suite-explorer/**/*.test.js',
        mocha: { ...mochaOpts, timeout: 60_000 },
        launchArgs: [
            join(root, 'test-explorer.code-workspace'),
            '--disable-extensions',
            ...userDataDirArgs('test-explorer'),
        ],
    });
}

{
    const root = watchingWorkspace('without-phpunit', {
        'phpunit.xml': testsuite('tests'),
        'tests/ATest.php': testCase('ATest'),
    });
    const files = 'out/tests/suite-language/**/*.test.js';
    const languagePackArgs = installedExtensionsUserDataDirArgs('language-zh-tw');
    configs.push(
        {
            label: 'language:en',
            files,
            mocha: mochaOpts,
            launchArgs: [root, '--disable-extensions', ...userDataDirArgs('language-en')],
            env: { DISPLAY_LANGUAGE: 'en' },
        },
        {
            label: 'language:zh-tw-install',
            files: 'out/tests/suite-language-pack/**/*.test.js',
            mocha: mochaOpts,
            installExtensions: ['MS-CEINTL.vscode-language-pack-zh-hant'],
            launchArgs: [root, ...languagePackArgs],
            env: { LANGUAGE_PACKS_FILE: join(languagePackArgs[1], 'languagepacks.json') },
        },
        {
            label: 'language:zh-tw',
            files,
            mocha: mochaOpts,
            launchArgs: [root, '--locale=zh-tw', ...languagePackArgs],
            env: { DISPLAY_LANGUAGE: 'zh-tw' },
        },
    );
}

const issue381Root = join(fixturesPath, 'issue-381/php-project');
const issue381Binary = 'vendor/bin/phpunit';
try {
    execSync(`php ${issue381Binary} --version`, { cwd: issue381Root, timeout: 10000 });
    const workspacePath = temporaryWorkspace(
        join(fixturesPath, 'workspaces/issue-381-workspace.code-workspace'),
    );

    configs.push({
        label: 'issue-381',
        files: 'out/tests/suite-issue-381/**/*.test.js',
        mocha: mochaOpts,
        launchArgs: [workspacePath, '--disable-extensions', ...userDataDirArgs('issue-381')],
        env: {
            ISSUE381_PHPUNIT_BINARY: issue381Binary,
        },
    });
} catch {
    // skip if phpunit not available
}

export default defineConfig(configs);
