import Module from 'node:module';
import * as vscode from 'vscode';

type Load = (request: string, ...rest: unknown[]) => unknown;

const loader = Module as unknown as { _load: Load };
const load = loader._load;
loader._load = (request, ...rest) =>
    request === 'vscode' ? vscode : load.call(loader, request, ...rest);
