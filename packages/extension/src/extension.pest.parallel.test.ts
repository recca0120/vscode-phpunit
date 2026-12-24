import { join } from 'node:path';
import { initTreeSitter } from '@vscode-phpunit/phpunit';
import { fixturePath } from '@vscode-phpunit/phpunit/testing';
import stripAnsi from 'strip-ansi';
import { afterEach, beforeAll, describe, expect, it, type Mock, vi } from 'vitest';
import type { TestItem, TestMessage } from 'vscode';
import { createExtensionContext } from '../fakes/extensionContext';
import { openWorkspace } from '../fakes/openWorkspace';
import { activateExtension } from '../test-support/harness';
import { stubs } from '../test-support/support';

const todo = 'tests/Unit/SkipTodoTest.php::it is a todo';
const withoutTodo = <T extends { passed: string[]; skipped: string[] }>(results: T) => ({
    ...results,
    passed: results.passed.filter((id) => id !== todo),
    skipped: results.skipped.filter((id) => id !== todo),
});

type Results = Record<'started' | 'errored', string[]> & { locations: unknown[][] };

const unreportedBy = (sequential: Results, parallel: Results) => ({
    started: parallel.started.filter((id) => !sequential.started.includes(id)),
    errored: parallel.errored.filter((id) => !sequential.errored.includes(id)),
});

const without = <T extends Results>(
    results: T,
    unreported: Pick<Results, 'started' | 'errored'>,
) => ({
    ...results,
    started: results.started.filter((id) => !unreported.started.includes(id)),
    errored: results.errored.filter((id) => !unreported.errored.includes(id)),
    locations: results.locations.filter(([id]) => !unreported.errored.includes(String(id))),
});

const archTests = [
    'tests/Unit/ArchTest.php::preset  → php ',
    'tests/Unit/ArchTest.php::preset  → security ',
    'tests/Unit/ArchTest.php::preset  → strict ',
];

const isWindowsConfigurationSuite = (line: string) =>
    /^ STARTED {2}\w:\\.+\\phpunit\.xml$/.test(line);

describe.skipIf(stubs.pest.length === 0)('Pest --parallel', () => {
    beforeAll(async () => initTreeSitter());
    afterEach(() => vi.clearAllMocks());

    const resultsOf = async (root: string, phpunit: string, args: string[], include?: string) => {
        vi.clearAllMocks();
        await openWorkspace({ root, settings: { php: 'php', phpunit, args } });
        const extension = await activateExtension(createExtensionContext());
        await extension.resolve();
        await extension.run(include);
        const testRun = extension.testRuns()[0];
        const ids = (method: unknown) =>
            [...new Set((method as Mock).mock.calls.map(([item]) => (item as TestItem).id))].sort();

        const printed = (testRun.appendOutput as Mock).mock.calls
            .flatMap(([text]) => stripAnsi(text).split('\r\n'))
            .filter((line) => /^( STARTED| {2}[✓⨯])/.test(line))
            .map((line) => line.replace(/\s+\d+ ms$/, ''))
            .sort();

        return {
            printed,
            started: ids(testRun.started),
            passed: ids(testRun.passed),
            failed: ids(testRun.failed),
            errored: ids(testRun.errored),
            skipped: ids(testRun.skipped),
            locations: [testRun.failed, testRun.errored]
                .flatMap((method) => (method as unknown as Mock).mock.calls)
                .flatMap(([item, messages]) =>
                    [messages as TestMessage | TestMessage[]]
                        .flat()
                        .map((message) => [
                            (item as TestItem).id,
                            message.location?.uri.fsPath,
                            message.location?.range.start.line,
                        ]),
                )
                .sort(),
        };
    };

    describe.each(stubs.pest)('Pest $name ($pestVersion)', ({ name, root, binary, args }) => {
        const fixture = (folder: string) => ({
            root: fixturePath(folder),
            binary: `../pest-stub/${name}/vendor/bin/pest`,
            args: [
                '-c',
                join(fixturePath(folder), 'phpunit.xml'),
                `--test-directory=../../${folder}/tests`,
            ],
        });

        it.each([
            ['every kind of test', { root, binary, args }],
            ['data sets with special names', fixture('pest-dataset-ids')],
            ['titles with symbols', fixture('pest-title-symbols')],
        ])('gives %s the same results as without it', async (_, project) => {
            const { printed: _sequentialLines, ...sequential } = await resultsOf(
                project.root,
                project.binary,
                project.args,
            );
            const { printed, ...parallel } = await resultsOf(project.root, project.binary, [
                ...project.args,
                '--parallel',
            ]);

            expect(sequential.passed.length).toBeGreaterThan(0);
            const unreported = unreportedBy(sequential, parallel);
            expect(withoutTodo(without(parallel, unreported))).toEqual(withoutTodo(sequential));
            expect(archTests).toEqual(expect.arrayContaining(unreported.errored));
            expect(
                unreported.started.filter(
                    (id) =>
                        !archTests.includes(id) &&
                        !parallel.started.some((other) => other.startsWith(`${id} with data set `)),
                ),
            ).toEqual([]);
            if (['v4', 'v5'].includes(name)) {
                expect(unreported).toEqual({ started: [], errored: [] });
            }
            expect(printed.filter((line) => /__pest_evaluable_|\(P\\/.test(line))).toEqual([]);
        });

        it.each([
            ['data sets with special names', fixture('pest-dataset-ids')],
            ['titles with symbols', fixture('pest-title-symbols')],
        ])('prints %s the same as without it', async (_, project) => {
            const sequential = await resultsOf(project.root, project.binary, project.args);
            const parallel = await resultsOf(project.root, project.binary, [
                ...project.args,
                '--parallel',
            ]);

            expect(sequential.printed.length).toBeGreaterThan(0);
            expect(parallel.printed).toEqual(
                sequential.printed
                    .filter((line) => !isWindowsConfigurationSuite(line))
                    .map((line) => line.replace('{@*}', '*/')),
            );
        });

        it('skips a todo, which Pest v3 and v4 pass without it', async () => {
            const sequential = await resultsOf(root, binary, args, todo);
            const parallel = await resultsOf(root, binary, [...args, '--parallel'], todo);

            expect(sequential).toMatchObject(
                name === 'v2' ? { passed: [], skipped: [todo] } : { passed: [todo], skipped: [] },
            );
            expect(parallel).toMatchObject({ passed: [], skipped: [todo] });
        });

        it('gives a single test its result', async () => {
            const id = 'tests/Unit/ExampleTest.php::test_description';

            const { passed } = await resultsOf(root, binary, [...args, '--parallel'], id);

            expect(passed).toEqual([id]);
        });
    });
});
