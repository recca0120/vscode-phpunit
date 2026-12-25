import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
    createProtocolConnection,
    InitializeRequest,
    type ProtocolConnection,
    ShutdownRequest,
} from 'vscode-languageserver/node';
import { startInMemoryServer } from '../test-support/inMemoryServer';

describe('language server', () => {
    let client: ProtocolConnection;

    beforeEach(() => {
        const { reader, writer } = startInMemoryServer();
        client = createProtocolConnection(reader, writer);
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
