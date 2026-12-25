import { PassThrough } from 'node:stream';
import { createConnection } from 'vscode-languageserver';
import type { MessageReader, MessageWriter } from 'vscode-languageserver/node';
import {
    createProtocolConnection,
    StreamMessageReader,
    StreamMessageWriter,
} from 'vscode-languageserver/node';
import { LanguageServer } from '../src/LanguageServer';

export type InMemoryServer = { reader: MessageReader; writer: MessageWriter; crash(): void };

export const startInMemoryServer = (): InMemoryServer => {
    const toServer = new PassThrough();
    const fromServer = new PassThrough();
    const toClient = fromServer.pipe(new PassThrough());
    const connection = createConnection(
        (logger) =>
            createProtocolConnection(
                new StreamMessageReader(toServer),
                new StreamMessageWriter(fromServer),
                logger,
            ),
        { shutdownReceived: false, initialize: () => {}, exit: () => connection.dispose() },
    );
    new LanguageServer(connection).start();

    return {
        reader: new StreamMessageReader(toClient),
        writer: new StreamMessageWriter(toServer),
        crash: () => {
            fromServer.unpipe(toClient);
            fromServer.resume();
            toClient.destroy();
        },
    };
};
