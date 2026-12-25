import type { TestDefinition } from '@vscode-phpunit/phpunit';
import {
    type CancellationToken,
    ConfigurationRequest,
    createProtocolConnection,
    DidChangeTextDocumentNotification,
    DidChangeWatchedFilesNotification,
    DidChangeWorkspaceFoldersNotification,
    DidOpenTextDocumentNotification,
    FileChangeType,
    InitializedNotification,
    InitializeRequest,
    LogMessageNotification,
    RegistrationRequest,
    UnregistrationRequest,
} from 'vscode-languageserver/node';
import {
    DebugPortRequest,
    DidAddTestNotification,
    DidChangeTestsNotification,
    DidReportRunNotification,
    FindFilesRequest,
    ListFilesRequest,
    ReloadRequest,
    type RunEvent,
    type RunParams,
    RunRequest,
} from '../src/protocol';
import { startInMemoryServer } from './inMemoryServer';

const methodsOf = (tests: TestDefinition[]): string[] =>
    tests.flatMap(({ methodName, children }) => [
        ...(methodName ? [methodName] : []),
        ...methodsOf(children ?? []),
    ]);

const flatten = (tests: TestDefinition[]): TestDefinition[] =>
    tests.flatMap((test) => [test, ...flatten(test.children ?? [])]);

export const startEditor = async (folders: string[]) => {
    const { reader, writer } = startInMemoryServer();
    const connection = createProtocolConnection(reader, writer);
    const listed = new Map(folders.map((folder) => [folder, new Map<string, string[]>()]));
    const logged: string[] = [];
    const received: string[] = [];
    const definitions = new Map<string, TestDefinition>();
    const watchers = new Set<string>();
    const editor = {
        logged,
        received,
        definitions,
        onRunEvent: (_event: RunEvent): void => {},
        settings: {} as Record<string, unknown>,
        watchers,
        findFiles: async (): Promise<string[]> => [],
        whenWatching: async (): Promise<void> => {},
        testsOf: (folder: string) => Object.fromEntries(listed.get(folder) ?? []),
        list: (folder: string, uris: string[]) =>
            connection.sendRequest(ListFilesRequest, { folder, uris }),
        reload: (folder: string) => connection.sendRequest(ReloadRequest, { folder }),
        run: (folder: string, tests?: TestDefinition[], knownTestIds: string[] = []) =>
            connection.sendRequest(RunRequest, { folder, run: 'run', tests, knownTestIds }),
        runWith: (params: Omit<RunParams, 'run' | 'knownTestIds'>, token?: CancellationToken) =>
            connection.sendRequest(RunRequest, { run: 'run', knownTestIds: [], ...params }, token),
        debugPort: (folder: string) => connection.sendRequest(DebugPortRequest, { folder }),
        saveFile: (uri: string) =>
            connection.sendNotification(DidChangeWatchedFilesNotification.type, {
                changes: [{ uri, type: FileChangeType.Changed }],
            }),
        open: (uri: string, text: string) =>
            connection.sendNotification(DidOpenTextDocumentNotification.type, {
                textDocument: { uri, languageId: 'php', version: 1, text },
            }),
        type: (uri: string, text: string) =>
            connection.sendNotification(DidChangeTextDocumentNotification.type, {
                textDocument: { uri, version: 2 },
                contentChanges: [{ text }],
            }),
        removeFolder: (uri: string) =>
            connection.sendNotification(DidChangeWorkspaceFoldersNotification.type, {
                event: { added: [], removed: [{ uri, name: uri }] },
            }),
        close: () => connection.dispose(),
    };

    connection.onRequest(ConfigurationRequest.type, ({ items }) =>
        items.map(({ section = '' }) => editor.settings[section] ?? null),
    );
    connection.onRequest(FindFilesRequest, () => editor.findFiles());
    connection.onRequest(RegistrationRequest.type, async ({ registrations }) => {
        await editor.whenWatching();
        for (const { id } of registrations) {
            watchers.add(id);
        }
    });
    connection.onRequest(UnregistrationRequest.type, ({ unregisterations }) => {
        for (const { id } of unregisterations) {
            watchers.delete(id);
        }
    });
    connection.onNotification(LogMessageNotification.type, ({ message }) => {
        logged.push(message);
    });
    connection.onNotification(DidAddTestNotification, ({ parentId, test }) => {
        received.push(`added ${test.id} to ${parentId}`);
    });
    connection.onNotification(DidReportRunNotification, ({ reported }) => {
        editor.onRunEvent(reported);
        if (reported.event === 'testStarted') {
            received.push(`started ${reported.result.id}`);
        }
    });
    connection.onNotification(DidChangeTestsNotification, ({ folder, parsed, deleted }) => {
        for (const { uri, tests } of parsed) {
            listed.get(folder)?.set(uri, methodsOf(tests));
            for (const test of flatten(tests)) {
                definitions.set(test.id, test);
            }
        }
        for (const uri of deleted) {
            listed.get(folder)?.delete(uri);
        }
    });
    connection.listen();

    await connection.sendRequest(InitializeRequest.type, {
        processId: null,
        rootUri: null,
        capabilities: { workspace: { workspaceFolders: true } },
        workspaceFolders: folders.map((uri) => ({ uri, name: uri })),
    });
    await connection.sendNotification(InitializedNotification.type, {});

    return editor;
};
