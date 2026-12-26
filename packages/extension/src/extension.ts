import 'reflect-metadata';
import { initTreeSitter } from '@vscode-phpunit/phpunit';
import {
    type CancellationToken,
    commands,
    type Disposable,
    type ExtensionContext,
    extensions,
    l10n,
    languages,
    type OutputChannel,
    type TestController,
    type TestRunProfile,
    TestRunProfileKind,
    type TestRunRequest,
    tests,
    window,
    workspace,
} from 'vscode';
import { CommandRegistry } from './Commands';
import { createParentContainer } from './container';
import { OpenDocumentWatcher } from './OpenDocumentWatcher';
import { PHPUnitLinkProvider } from './Output/PHPUnitLinkProvider';
import { FileCoverageAdapter } from './Run/FileCoverageAdapter';
import { RunDispatcher } from './RunDispatcher';
import { WorkspaceFolderManager } from './WorkspaceFolderManager';

export async function activate(context: ExtensionContext) {
    initTreeSitter().catch(() => {
        // tree-sitter init failed; TestParser will use php-parser fallback
    });

    const ctrl = tests.createTestController('phpunit', 'PHPUnit');
    const outputChannel = window.createOutputChannel('PHPUnit Debug', 'phpunit');
    const parentContainer = createParentContainer(ctrl, outputChannel);
    const folderManager = parentContainer.get(WorkspaceFolderManager);

    await folderManager.initialize();

    setupControllerHandlers(ctrl, folderManager, context);

    context.subscriptions.push(await parentContainer.get(OpenDocumentWatcher).startWatching());

    context.subscriptions.push(folderManager.registerFolderChangeListener());

    const dispatcher = parentContainer.get(RunDispatcher);
    const { testRunProfile, phpDebugListener } = createRunProfiles(ctrl, dispatcher);

    const commandRegistry = new CommandRegistry(folderManager, testRunProfile);
    registerCommands(context, commandRegistry);

    registerDisposables(context, ctrl, outputChannel, folderManager, phpDebugListener);

    return {
        testController: ctrl,
        testRunProfile,
        onDidReload: folderManager.onDidReload,
    };
}

function setupControllerHandlers(
    ctrl: TestController,
    folderManager: WorkspaceFolderManager,
    context: ExtensionContext,
): void {
    let activeWatchers: Disposable[] = [];

    ctrl.refreshHandler = () => folderManager.reloadAll();

    ctrl.resolveHandler = async (item) => {
        if (!item) {
            await folderManager.enqueue(async () => {
                for (const watcher of activeWatchers) {
                    watcher.dispose();
                }
                activeWatchers = [];

                await folderManager.reload();

                activeWatchers = await Promise.all(
                    folderManager
                        .contexts()
                        .map((folderContext) => folderContext.watcher.startWatching()),
                );
            });
            return;
        }

        if (item.uri) {
            await folderManager.contextAt(item.uri)?.tree.add(item.uri);
        }
    };

    context.subscriptions.push({
        dispose: () => {
            for (const watcher of activeWatchers) {
                watcher.dispose();
            }
            activeWatchers = [];
        },
    });
}

function createRunProfiles(ctrl: TestController, dispatcher: RunDispatcher) {
    const runHandler = async (request: TestRunRequest, cancellation: CancellationToken) => {
        if (!request.continuous && workspace.getConfiguration('phpunit').get('saveBeforeTest')) {
            await workspace.saveAll(false);
        }
        await dispatcher.dispatch(request, cancellation);
    };
    const createProfile = (label: string, kind: TestRunProfileKind, runsContinuously = false) => {
        const profile = ctrl.createRunProfile(
            label,
            kind,
            runHandler,
            true,
            undefined,
            runsContinuously,
        );
        profile.configureHandler = () =>
            commands.executeCommand(
                'workbench.action.openSettings',
                '@ext:recca0120.vscode-phpunit',
            );

        return profile;
    };

    const testRunProfile = createProfile(l10n.t('Run Tests'), TestRunProfileKind.Run, true);

    let debugProfile: TestRunProfile | undefined;
    const offerDebugging = () => {
        if (debugProfile || !extensions.getExtension('xdebug.php-debug')) {
            return;
        }
        debugProfile = createProfile(l10n.t('Debug Tests'), TestRunProfileKind.Debug);
    };
    offerDebugging();
    const phpDebugListener = extensions.onDidChange(offerDebugging);

    const coverageProfile = createProfile(l10n.t('Run with Coverage'), TestRunProfileKind.Coverage);

    coverageProfile.loadDetailedCoverage = async (_testRun, coverage) => {
        if (coverage instanceof FileCoverageAdapter) {
            return coverage.generateDetailedCoverage();
        }
        return [];
    };

    return { testRunProfile, phpDebugListener };
}

function registerCommands(context: ExtensionContext, commandRegistry: CommandRegistry) {
    context.subscriptions.push(
        commandRegistry.reload(),
        commandRegistry.runAll(),
        commandRegistry.runFile(),
        commandRegistry.runTestAtCursor(),
        commandRegistry.runByGroup(),
        commandRegistry.rerun(),
    );
}

function registerDisposables(
    context: ExtensionContext,
    ctrl: TestController,
    outputChannel: OutputChannel,
    folderManager: WorkspaceFolderManager,
    phpDebugListener: Disposable,
) {
    const linkProvider = new PHPUnitLinkProvider(() =>
        folderManager.contexts().map((folderContext) => folderContext.phpUnitXML),
    );

    context.subscriptions.push(
        ctrl,
        outputChannel,
        folderManager,
        phpDebugListener,
        workspace.onDidChangeConfiguration((event) => {
            if (event.affectsConfiguration('phpunit')) {
                for (const folderContext of folderManager) {
                    folderContext.configuration.updateWorkspaceConfiguration(
                        workspace.getConfiguration('phpunit', folderContext.folder.uri),
                    );
                }
            }
        }),
        languages.registerDocumentLinkProvider({ language: 'phpunit' }, linkProvider),
    );
}
