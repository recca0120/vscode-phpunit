import { PassThrough } from 'node:stream';
import { createServer } from '@vscode-phpunit/server';
import { createConnection } from 'vscode-languageserver/node';
import { StreamMessageReader, StreamMessageWriter } from 'vscode-languageserver-protocol/node';
import type { Transport } from '../src/LanguageClient/createTransport';

export function createTransport(): Transport {
    const toServer = new PassThrough();
    const toClient = new PassThrough();
    createServer(
        createConnection(new StreamMessageReader(toServer), new StreamMessageWriter(toClient)),
    );

    return {
        reader: new StreamMessageReader(toClient),
        writer: new StreamMessageWriter(toServer),
        dispose: () => {
            toServer.end();
            toClient.end();
        },
    };
}
