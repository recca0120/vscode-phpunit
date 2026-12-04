import type { Container } from 'inversify';
import type { WorkspaceFolder } from 'vscode';

export type ChildContainerFactory = (folder: WorkspaceFolder) => Container;

export const TYPES = {
    TestController: Symbol.for('TestController'),
    OutputChannel: Symbol.for('OutputChannel'),
    FileChangedEmitter: Symbol.for('FileChangedEmitter'),
    WorkspaceFolder: Symbol.for('WorkspaceFolder'),
    ChildContainerFactory: Symbol.for('ChildContainerFactory'),
};
