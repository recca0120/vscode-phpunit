import { fork } from 'node:child_process';
import { join } from 'node:path';
import {
    IPCMessageReader,
    IPCMessageWriter,
    type MessageReader,
    type MessageWriter,
} from 'vscode-languageserver-protocol/node';

export type Transport = {
    reader: MessageReader;
    writer: MessageWriter;
    dispose: () => void;
};

export function createTransport(): Transport {
    const server = fork(join(__dirname, 'server.js'), ['--node-ipc']);

    return {
        reader: new IPCMessageReader(server),
        writer: new IPCMessageWriter(server),
        dispose: () => server.kill(),
    };
}
