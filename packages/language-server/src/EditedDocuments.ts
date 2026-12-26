import { type ReadText, readTextFile } from '@vscode-phpunit/phpunit';
import { URI } from 'vscode-uri';

export class EditedDocuments {
    private readonly texts = new Map<string, string>();

    readonly read: ReadText = async (file) =>
        this.texts.get(URI.file(file).toString()) ?? readTextFile(file);

    async open(uri: URI, text: string): Promise<boolean> {
        this.edit(uri, text);
        const saved = await readTextFile(uri.fsPath).catch(() => undefined);
        if (text !== saved) {
            return true;
        }
        if (this.texts.get(uri.toString()) === text) {
            this.forget(uri);
        }

        return false;
    }

    edit(uri: URI, text: string): void {
        this.texts.set(uri.toString(), text);
    }

    forget(uri: URI): boolean {
        return this.texts.delete(uri.toString());
    }
}
