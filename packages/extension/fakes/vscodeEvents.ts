import type { Mock } from 'vitest';
import {
    type ConfigurationChangeEvent,
    type TextDocument,
    type TextDocumentChangeEvent,
    type TextDocumentContentChangeEvent,
    Uri,
    type WorkspaceFolder,
    type WorkspaceFoldersChangeEvent,
    workspace,
} from 'vscode';
import { everyMessageIsHandled } from './languageClient';
import { createTextDocument } from './textDocument';

type Listener<E> = (event: E) => unknown;

const listenersOf = <E>(event: unknown): Listener<E>[] =>
    (event as Mock).mock.calls
        .filter(([listener]) => typeof listener === 'function')
        .map(([listener, receiver]) => (receiver ? listener.bind(receiver) : listener));

const listenerOf =
    <E>(event: unknown): Listener<E> =>
    (payload) =>
        Promise.all(listenersOf<E>(event).map((listener) => listener(payload)));

const fire = async <E>(event: unknown, payload: E) => {
    await listenerOf<E>(event)(payload);
    await everyMessageIsHandled();
};

export const configurationListener = () =>
    listenerOf<ConfigurationChangeEvent>(workspace.onDidChangeConfiguration);

export const workspaceFoldersListener = () =>
    listenerOf<WorkspaceFoldersChangeEvent>(workspace.onDidChangeWorkspaceFolders);

export const openTextDocument = (document: TextDocument) =>
    fire<TextDocument>(workspace.onDidOpenTextDocument, document);

export const closeTextDocument = (document: TextDocument) =>
    fire<TextDocument>(workspace.onDidCloseTextDocument, document);

export const changeTextDocument = (document: TextDocument) =>
    fire<TextDocumentChangeEvent>(workspace.onDidChangeTextDocument, {
        document,
        contentChanges: [],
        reason: undefined,
    });

export const changeConfiguration = (changedKeys: string[]) =>
    fire<ConfigurationChangeEvent>(workspace.onDidChangeConfiguration, {
        affectsConfiguration: (section: string) =>
            changedKeys.some((key) => key === section || key.startsWith(`${section}.`)),
    });

export const changeWorkspaceFolders = ({
    added = [],
    removed = [],
}: {
    added?: WorkspaceFolder[];
    removed?: WorkspaceFolder[];
}) => {
    const removedUris = new Set(removed.map((folder) => folder.uri.toString()));
    const folders = [...(workspace.workspaceFolders ?? []), ...added]
        .filter((folder) => !removedUris.has(folder.uri.toString()))
        .map((folder, index) => ({ ...folder, index }));
    Object.defineProperty(workspace, 'workspaceFolders', { value: folders });

    return fire<WorkspaceFoldersChangeEvent>(workspace.onDidChangeWorkspaceFolders, {
        added,
        removed,
    });
};

export const editTextDocument = (file: string, text: string) => {
    const document = { ...createTextDocument(text, Uri.file(file)), isDirty: true };
    const others = workspace.textDocuments.filter(
        (opened) => opened.uri.toString() !== document.uri.toString(),
    );
    Object.defineProperty(workspace, 'textDocuments', { value: [...others, document] });

    return fire<TextDocumentChangeEvent>(workspace.onDidChangeTextDocument, {
        document,
        contentChanges: [{ text } as TextDocumentContentChangeEvent],
        reason: undefined,
    });
};
