import { PassThrough } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
    createConnection,
    createProtocolConnection,
    InitializeRequest,
    type ProtocolConnection,
    ShutdownRequest,
    StreamMessageReader,
    StreamMessageWriter,
} from 'vscode-languageserver/node';
import { LanguageServer } from './LanguageServer';

describe('language server', () => {
    let client: ProtocolConnection;

    beforeEach(() => {
        const toServer = new PassThrough();
        const toClient = new PassThrough();
        new LanguageServer(createConnection(toServer, toClient)).start();
        client = createProtocolConnection(
            new StreamMessageReader(toClient),
            new StreamMessageWriter(toServer),
        );
        client.listen();
    });
    afterEach(() => client.dispose());

    const initialize = () =>
        client.sendRequest(InitializeRequest.type, {
            processId: null,
            rootUri: null,
            capabilities: {},
            workspaceFolders: null,
        });

    it('tells its name when an editor starts it', async () => {
        const { serverInfo } = await initialize();

        expect(serverInfo).toEqual({ name: 'phpunit-language-server' });
    });

    it('answers when the editor shuts it down', async () => {
        await initialize();

        expect(await client.sendRequest(ShutdownRequest.type)).toBeNull();
    });
});
