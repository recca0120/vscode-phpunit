import type { Disposable } from 'vscode';
import {
    createProtocolConnection,
    ExitNotification,
    InitializedNotification,
    InitializeRequest,
    ShutdownRequest,
} from 'vscode-languageserver-protocol/node';
import { createTransport } from './createTransport';

export async function startLanguageClient(): Promise<Disposable> {
    const transport = createTransport();
    const connection = createProtocolConnection(transport.reader, transport.writer);
    connection.listen();

    await connection.sendRequest(InitializeRequest.type, {
        processId: process.pid,
        rootUri: null,
        capabilities: {},
    });
    await connection.sendNotification(InitializedNotification.type, {});

    return {
        dispose: async () => {
            await connection.sendRequest(ShutdownRequest.type);
            await connection.sendNotification(ExitNotification.type);
            connection.dispose();
            transport.dispose();
        },
    };
}
