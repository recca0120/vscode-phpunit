import { PassThrough } from 'node:stream';
import { createConnection } from 'vscode-languageserver';
import type { MessageReader, MessageWriter } from 'vscode-languageserver/node';
import {
    createProtocolConnection,
    StreamMessageReader,
    StreamMessageWriter,
} from 'vscode-languageserver/node';
import { LanguageServer } from '../src/LanguageServer';

export const startInMemoryServer = (): { reader: MessageReader; writer: MessageWriter } => {
    const toServer = new PassThrough();
    const toClient = new PassThrough();
    const connection = createConnection(
        (logger) =>
            createProtocolConnection(
                new StreamMessageReader(toServer),
                new StreamMessageWriter(toClient),
                logger,
            ),
        { shutdownReceived: false, initialize: () => {}, exit: () => connection.dispose() },
    );
    new LanguageServer(connection).start();

    return {
        reader: new StreamMessageReader(toClient),
        writer: new StreamMessageWriter(toServer),
    };
};
