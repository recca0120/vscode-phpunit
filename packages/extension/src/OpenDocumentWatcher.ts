import { inject, injectable } from 'inversify';
import { type Disposable, type TextDocumentChangeEvent, type Uri, workspace } from 'vscode';
import { WorkspaceFolderManager } from './WorkspaceFolderManager';

const TYPING_PAUSE_MS = 300;

@injectable()
export class OpenDocumentWatcher {
    private listeners: Disposable[] = [];
    private typingTimers = new Map<string, ReturnType<typeof setTimeout>>();

    constructor(@inject(WorkspaceFolderManager) private folderManager: WorkspaceFolderManager) {}

    async startWatching(): Promise<Disposable> {
        await Promise.all(workspace.textDocuments.map((document) => this.add(document.uri)));

        this.listeners = [
            workspace.onDidOpenTextDocument((document) => {
                this.add(document.uri);
            }),
            workspace.onDidChangeTextDocument((event) => this.updateOnceTypingPauses(event)),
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
        clearTimeout(this.typingTimers.get(key));
        this.typingTimers.set(
            key,
            setTimeout(() => {
                this.typingTimers.delete(key);
                this.folderManager.contextAt(uri)?.tree.update(uri);
            }, TYPING_PAUSE_MS),
        );
    }
}
