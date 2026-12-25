import type { ReadText } from '../TestParser/TestParser';

const MAX_TEXTS = 16;

export class ReadAhead {
    private readonly waiting = new Set<string>();
    private readonly texts = new Map<string, Promise<string>>();

    constructor(private readonly readText: ReadText) {}

    start(file: string): void {
        if (!this.texts.has(file)) {
            this.waiting.add(file);
        }
        this.readNext();
    }

    read(file: string): Promise<string> {
        const text = this.texts.get(file) ?? this.readText(file);
        this.forget(file);

        return text;
    }

    forget(file: string): void {
        this.waiting.delete(file);
        this.texts.delete(file);
        this.readNext();
    }

    private readNext(): void {
        for (const file of this.waiting) {
            if (this.texts.size >= MAX_TEXTS) {
                return;
            }
            this.waiting.delete(file);
            const text = this.readText(file);
            text.catch(() => {});
            this.texts.set(file, text);
        }
    }
}
