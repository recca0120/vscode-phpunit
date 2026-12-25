import { join } from 'node:path';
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
import { ProjectInfo } from './ProjectInfo';
import { RunDispatcher } from './RunDispatcher';
import { TYPES } from './symbols';
import {
    ContinuousRunManager,
    DebugSessionManager,
    RunHandler,
    RunQueueBuilder,
} from './TestExecution';
import { TestTree } from './TestTree';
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
    container.bind(RunDispatcher).toSelf().inSingletonScope();
    return container;
}

function createChildContainer(parent: Container, workspaceFolder: WorkspaceFolder): Container {
    const child = new Container({ parent });

    child.bind(TYPES.WorkspaceFolder).toConstantValue(workspaceFolder);
    child.bind(TYPES.FileChangedEmitter).toConstantValue(new EventEmitter<Uri>());

    child.bind(ProjectInfo).toConstantValue(new ProjectInfo(workspaceFolder.uri.fsPath));

    child
        .bind(Configuration)
        .toDynamicValue(
            () => new Configuration(workspace.getConfiguration('phpunit', workspaceFolder.uri)),
        )
        .inSingletonScope();

    child.bind(ObserverFactory).toSelf().inSingletonScope();
    child.bind(TestTree).toSelf().inSingletonScope();
    child.bind(RunQueueBuilder).toSelf().inSingletonScope();
    child.bind(DebugSessionManager).toSelf().inSingletonScope();
    child.bind(RunHandler).toSelf().inSingletonScope();
    child.bind(ContinuousRunManager).toSelf().inSingletonScope();
    return child;
}
