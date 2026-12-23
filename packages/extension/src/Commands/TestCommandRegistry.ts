import {
    CancellationTokenSource,
    commands,
    type Disposable,
    type TestItem,
    type TestRunProfile,
    type TestRunRequest,
    TestRunRequest as TestRunRequestImpl,
    type Uri,
    window,
} from 'vscode';
import type { WorkspaceFolderContext } from '../WorkspaceFolderContext';
import type { WorkspaceFolderManager } from '../WorkspaceFolderManager';

export class TestCommandRegistry {
    constructor(
        private folderManager: WorkspaceFolderManager,
        private testRunProfile: TestRunProfile,
    ) {}

    reload(): Disposable {
        return commands.registerCommand('phpunit.reload', async () => {
            await this.folderManager.reloadAll();
        });
    }

    runAll(): Disposable {
        return commands.registerCommand('phpunit.run-all', async () => {
            await this.run(undefined);
        });
    }

    runFile(): Disposable {
        return commands.registerCommand('phpunit.run-file', async () => {
            await this.runWithEditor((ctx, uri) => ctx.tree.itemsInFile(uri));
        });
    }

    runTestAtCursor(): Disposable {
        return commands.registerCommand('phpunit.run-test-at-cursor', async () => {
            await this.runWithEditor((ctx, uri) => {
                const editor = window.activeTextEditor;
                return editor ? ctx.tree.itemsAt(uri, editor.selection.active) : [];
            });
        });
    }

    runByGroup(): Disposable {
        return commands.registerCommand('phpunit.run-by-group', async () => {
            let groups = this.findAllGroups();

            if (groups.length === 0) {
                await this.folderManager.reloadAll();
                groups = this.findAllGroups();
            }

            if (groups.length === 0) {
                window.showInformationMessage(
                    'No PHPUnit groups found. Add @group annotations or #[Group] attributes to your tests.',
                );
                return;
            }

            const selected = await window.showQuickPick(groups, {
                placeHolder: 'Select a PHPUnit group to run',
                title: 'Run Tests by Group',
            });
            if (!selected) {
                return;
            }

            const tests = this.findTestsByGroup(selected);
            if (tests.length > 0) {
                await this.run(tests);
            }
        });
    }

    rerun(): Disposable {
        return commands.registerCommand('phpunit.rerun', async () => {
            const request = this.findMostRecentRequest();
            if (!request) {
                return;
            }

            await this.run(this.findTestsByRequest(request), request.profile);
        });
    }

    private findAllGroups(): string[] {
        const groups = this.folderManager.contexts().flatMap(({ tree }) => tree.groups());

        return [...new Set(groups)].sort();
    }

    private findTestsByGroup(group: string): TestItem[] {
        return this.folderManager.contexts().flatMap(({ tree }) => tree.itemsInGroup(group));
    }

    private findMostRecentRequest(): TestRunRequest | undefined {
        return this.folderManager
            .contexts()
            .map(({ runHandler }) => runHandler)
            .filter((runHandler) => runHandler.getPreviousRequest() !== undefined)
            .sort((a, b) => b.getLastRunAt() - a.getLastRunAt())[0]
            ?.getPreviousRequest();
    }

    private findTestsByRequest(request: TestRunRequest): TestItem[] | undefined {
        const tests = this.folderManager
            .contexts()
            .flatMap((folderContext) => folderContext.tree.itemsOf(request) ?? []);

        return tests.length > 0 ? tests : undefined;
    }

    private async runWithEditor(
        findTests: (ctx: WorkspaceFolderContext, uri: Uri) => TestItem[],
    ): Promise<void> {
        const uri = window.activeTextEditor?.document.uri;
        if (!uri) {
            return;
        }

        const ctx = this.folderManager.contextAt(uri);
        if (!ctx) {
            return;
        }

        const tests = findTests(ctx, uri);
        if (tests.length === 0) {
            return;
        }

        await this.run(tests);
    }

    private async run(
        include: readonly TestItem[] | undefined,
        profile: TestRunProfile = this.testRunProfile,
    ) {
        const cts = new CancellationTokenSource();
        try {
            await profile.runHandler(
                new TestRunRequestImpl(include, undefined, profile),
                cts.token,
            );
        } finally {
            cts.dispose();
        }
    }
}
