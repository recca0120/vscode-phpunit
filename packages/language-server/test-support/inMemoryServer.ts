import { PassThrough } from 'node:stream';
import { createConnection } from 'vscode-languageserver';
import type { MessageReader, MessageWriter } from 'vscode-languageserver/node';
import {
    createProtocolConnection,
    StreamMessageReader,
    StreamMessageWriter,
} from 'vscode-languageserver/node';
import { LanguageServer } from '../src/LanguageServer';

export type InMemoryServer = {
    reader: MessageReader;
    writer: MessageWriter;
    refuseMessages(): void;
    crash(): void;
};

export const startInMemoryServer = (): InMemoryServer => {
    const fromClient = new PassThrough();
    const toServer = fromClient.pipe(new PassThrough(), { end: false });
    const fromServer = new PassThrough();
    const toClient = fromServer.pipe(new PassThrough());
    const endProcess = () => {
        fromClient.unpipe(toServer);
        fromClient.resume();
        fromServer.unpipe(toClient);
        fromServer.resume();
        toClient.destroy();
    };
    const refuseMessages = () => {
        fromClient.write = (...args: unknown[]) => {
            const written = args[args.length - 1] as (error: Error) => void;
            written(new Error('Channel closed'));

            return false;
        };
    };
    const connection = createConnection(
        (logger) =>
            createProtocolConnection(
                new StreamMessageReader(toServer),
                new StreamMessageWriter(fromServer),
                logger,
            ),
        { shutdownReceived: false, initialize: () => {}, exit: endProcess },
    );
    new LanguageServer(connection).start();

    return {
        reader: new StreamMessageReader(toClient),
        writer: new StreamMessageWriter(fromClient),
        refuseMessages,
        crash: endProcess,
    };
};
