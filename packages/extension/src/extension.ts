import 'reflect-metadata';
import {
    type CancellationToken,
    commands,
    type ExtensionContext,
    extensions,
    l10n,
    languages,
    type OutputChannel,
    type TestController,
    TestRunProfileKind,
    type TestRunRequest,
    tests,
    window,
    workspace,
} from 'vscode';
import { PHPUnitLinkProvider, TestCommandRegistry } from './Commands';
import { createParentContainer } from './container';
import { PHPUnitClient } from './LanguageClient/PHPUnitClient';
import { FileCoverageAdapter } from './TestExecution/FileCoverageAdapter';
import { TestRunDispatcher } from './TestRunDispatcher';
import { WorkspaceFolderManager } from './WorkspaceFolderManager';

export async function activate(context: ExtensionContext) {
    const ctrl = tests.createTestController('phpunit', 'PHPUnit');
    const outputChannel = window.createOutputChannel('PHPUnit Debug', 'phpunit');
    const parentContainer = createParentContainer(ctrl, outputChannel);
    const folderManager = parentContainer.get(WorkspaceFolderManager);

    const languageClient = parentContainer.get(PHPUnitClient);
    context.subscriptions.push(languageClient);

    await folderManager.initialize().catch(() => {});

    setupControllerHandlers(ctrl, folderManager);

    context.subscriptions.push(folderManager.registerFolderChangeListener());

    const dispatcher = parentContainer.get(TestRunDispatcher);
    const testRunProfile = createRunProfiles(ctrl, dispatcher);

    const testCommandRegistry = new TestCommandRegistry(folderManager, testRunProfile);
    registerCommands(context, testCommandRegistry);

    registerDisposables(context, ctrl, outputChannel, folderManager);

    return {
        testController: ctrl,
        testRunProfile,
        onDidReload: folderManager.onDidReload,
        languageClient,
    };
}

function setupControllerHandlers(
    ctrl: TestController,
    folderManager: WorkspaceFolderManager,
): void {
    ctrl.refreshHandler = () => folderManager.reloadAll();

    ctrl.resolveHandler = async (item) => {
        if (!item) {
            await folderManager.reloadAll();
            return;
        }

        if (item.uri) {
            await folderManager.listFile(item.uri);
        }
    };
}

function createRunProfiles(ctrl: TestController, dispatcher: TestRunDispatcher) {
    const runHandler = async (request: TestRunRequest, cancellation: CancellationToken) => {
        if (!request.continuous && workspace.getConfiguration('phpunit').get('saveBeforeTest')) {
            await workspace.saveAll(false);
        }
        await dispatcher.dispatch(request, cancellation);
    };

    const testRunProfile = ctrl.createRunProfile(
        l10n.t('Run Tests'),
        TestRunProfileKind.Run,
        runHandler,
        true,
        undefined,
        true,
    );

    const profiles = [testRunProfile];

    if (extensions.getExtension('xdebug.php-debug') !== undefined) {
        profiles.push(
            ctrl.createRunProfile(
                l10n.t('Debug Tests'),
                TestRunProfileKind.Debug,
                runHandler,
                true,
                undefined,
                false,
            ),
        );
    }

    const coverageProfile = ctrl.createRunProfile(
        l10n.t('Run with Coverage'),
        TestRunProfileKind.Coverage,
        runHandler,
        true,
        undefined,
        false,
    );
    profiles.push(coverageProfile);
    for (const profile of profiles) {
        profile.configureHandler = () =>
            commands.executeCommand(
                'workbench.action.openSettings',
                '@ext:recca0120.vscode-phpunit',
            );
    }

    coverageProfile.loadDetailedCoverage = async (_testRun, coverage) => {
        if (coverage instanceof FileCoverageAdapter) {
            return coverage.generateDetailedCoverage();
        }
        return [];
    };

    return testRunProfile;
}

function registerCommands(context: ExtensionContext, testCommandRegistry: TestCommandRegistry) {
    context.subscriptions.push(
        testCommandRegistry.reload(),
        testCommandRegistry.runAll(),
        testCommandRegistry.runFile(),
        testCommandRegistry.runTestAtCursor(),
        testCommandRegistry.runByGroup(),
        testCommandRegistry.rerun(),
    );
}

function registerDisposables(
    context: ExtensionContext,
    ctrl: TestController,
    outputChannel: OutputChannel,
    folderManager: WorkspaceFolderManager,
) {
    const linkProvider = new PHPUnitLinkProvider(() =>
        folderManager.contexts().map((folderContext) => folderContext.project),
    );

    context.subscriptions.push(ctrl, outputChannel, folderManager);
    context.subscriptions.push(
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
