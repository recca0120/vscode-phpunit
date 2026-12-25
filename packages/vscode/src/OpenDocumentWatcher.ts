import { access } from 'node:fs/promises';
import { inject, injectable } from 'inversify';
import { type Disposable, type TextDocumentChangeEvent, type Uri, workspace } from 'vscode';
import { WorkspaceFolderManager } from './WorkspaceFolderManager';

const TYPING_PAUSE_MS = 300;

@injectable()
export class OpenDocumentWatcher {
    private listeners: Disposable[] = [];
    private readonly edited = new Set<string>();
    private typingTimers = new Map<string, ReturnType<typeof setTimeout>>();

    constructor(@inject(WorkspaceFolderManager) private folderManager: WorkspaceFolderManager) {}

    async startWatching(): Promise<Disposable> {
        await Promise.all(workspace.textDocuments.map((document) => this.add(document.uri)));

        this.listeners = [
            workspace.onDidOpenTextDocument((document) => {
                this.add(document.uri);
            }),
            workspace.onDidChangeTextDocument((event) => this.updateOnceTypingPauses(event)),
            workspace.onDidCloseTextDocument(({ uri }) => this.showSavedText(uri)),
        ];

        return { dispose: () => this.dispose() };
    }

    dispose(): void {
        for (const listener of this.listeners) {
            listener.dispose();
        }
        this.listeners = [];
        this.typingTimers.forEach(clearTimeout);
        this.typingTimers.clear();
        this.edited.clear();
    }

    private async add(uri: Uri): Promise<void> {
        await this.folderManager.contextAt(uri)?.tree.add(uri);
    }

    private updateOnceTypingPauses({ document, contentChanges }: TextDocumentChangeEvent): void {
        if (contentChanges.length === 0) {
            return;
        }

        const { uri } = document;
        const key = uri.toString();
        this.edited.add(key);
        clearTimeout(this.typingTimers.get(key));
        this.typingTimers.set(
            key,
            setTimeout(() => {
                this.typingTimers.delete(key);
                this.update(uri);
            }, TYPING_PAUSE_MS),
        );
    }

    private showSavedText(uri: Uri): void {
        const key = uri.toString();
        if (!this.edited.delete(key)) {
            return;
        }

        clearTimeout(this.typingTimers.get(key));
        this.typingTimers.delete(key);
        this.update(uri);
    }

    private async update(uri: Uri): Promise<void> {
        const tree = this.folderManager.contextAt(uri)?.tree;
        const deleted = await access(uri.fsPath).then(
            () => false,
            () => true,
        );
        await (deleted ? tree?.remove(uri) : tree?.update(uri));
    }
}
