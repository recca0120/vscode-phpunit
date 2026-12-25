import type { TextDocument } from 'vscode';

const TYPING_PAUSE_MS = 300;

export class TypingPause {
    private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();

    after({ uri }: TextDocument, task: () => void): void {
        const key = uri.toString();
        clearTimeout(this.timers.get(key));
        this.timers.set(
            key,
            setTimeout(() => {
                this.timers.delete(key);
                task();
            }, TYPING_PAUSE_MS),
        );
    }

    cancel({ uri }: TextDocument): void {
        const key = uri.toString();
        clearTimeout(this.timers.get(key));
        this.timers.delete(key);
    }

    dispose(): void {
        this.timers.forEach(clearTimeout);
        this.timers.clear();
    }
}
