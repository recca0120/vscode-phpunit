import { join } from 'node:path';
import {
    BinaryDetector,
    ComposerAutoload,
    createDefaultAstParser,
    PHPUnitXML,
    TestIndex,
    TestParser,
} from '@vscode-phpunit/phpunit';
import { Container } from 'inversify';
import {
    EventEmitter,
    type OutputChannel,
    type TestController,
    type Uri,
    type WorkspaceFolder,
    workspace,
} from 'vscode';
import { Configuration } from './Configuration';
import { PHPUnitClient } from './LanguageClient/PHPUnitClient';
import { ObserverFactory } from './Observers';
import { Project } from './Project';
import {
    DebugSessionManager,
    TestQueueBuilder,
    TestRunHandler,
    TestWatchManager,
} from './TestExecution';
import { TestRunDispatcher } from './TestRunDispatcher';
import { TestTree } from './TestTree';
import { TYPES } from './types';
import { WorkspaceFolderManager } from './WorkspaceFolderManager';

export function createParentContainer(
    ctrl: TestController,
    outputChannel: OutputChannel,
): Container {
    const container = new Container();

    container.bind(TYPES.TestController).toConstantValue(ctrl);
    container.bind(TYPES.OutputChannel).toConstantValue(outputChannel);
    container
        .bind(PHPUnitClient)
        .toDynamicValue(() => new PHPUnitClient(join(__dirname, 'server.js')))
        .inSingletonScope();

    container
        .bind(TYPES.ChildContainerFactory)
        .toConstantValue((folder: WorkspaceFolder) => createChildContainer(container, folder));

    container.bind(WorkspaceFolderManager).toSelf().inSingletonScope();
    container.bind(TestRunDispatcher).toSelf().inSingletonScope();
    return container;
}

function createChildContainer(parent: Container, workspaceFolder: WorkspaceFolder): Container {
    const child = new Container({ parent });

    child.bind(TYPES.WorkspaceFolder).toConstantValue(workspaceFolder);
    child.bind(TYPES.FileChangedEmitter).toConstantValue(new EventEmitter<Uri>());

    child.bind(Project).toConstantValue(new Project(workspaceFolder.uri.fsPath));

    child
        .bind(PHPUnitXML)
        .toDynamicValue(() => new PHPUnitXML())
        .inSingletonScope();
    child
        .bind(BinaryDetector)
        .toDynamicValue(() => new BinaryDetector(workspaceFolder.uri.fsPath))
        .inSingletonScope();
    child
        .bind(Configuration)
        .toDynamicValue(
            (ctx) =>
                new Configuration(
                    workspace.getConfiguration('phpunit', workspaceFolder.uri),
                    ctx.get(BinaryDetector),
                ),
        )
        .inSingletonScope();

    child
        .bind(TestParser)
        .toDynamicValue((context) => {
            const phpUnitXML = context.get(PHPUnitXML);
            return new TestParser(phpUnitXML, createDefaultAstParser());
        })
        .inSingletonScope();

    child.bind(ObserverFactory).toSelf().inSingletonScope();
    child
        .bind(ComposerAutoload)
        .toDynamicValue((context) => {
            const phpUnitXML = context.get(PHPUnitXML);
            return new ComposerAutoload(() => phpUnitXML.root());
        })
        .inSingletonScope();
    child
        .bind(TestIndex)
        .toDynamicValue(
            (context) =>
                new TestIndex(
                    context.get(PHPUnitXML),
                    context.get(TestParser),
                    context.get(ComposerAutoload),
                ),
        )
        .inSingletonScope();
    child.bind(TestTree).toSelf().inSingletonScope();
    child.bind(TestQueueBuilder).toSelf().inSingletonScope();
    child.bind(DebugSessionManager).toSelf().inSingletonScope();
    child.bind(TestRunHandler).toSelf().inSingletonScope();
    child.bind(TestWatchManager).toSelf().inSingletonScope();
    return child;
}
