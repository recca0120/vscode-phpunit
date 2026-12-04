import { inject, injectable } from 'inversify';
import type { TestController } from 'vscode';
import { TYPES } from './types';
import type { WorkspaceFolderContext } from './WorkspaceFolderContext';

@injectable()
export class TestExplorerLayout {
    private multi = false;

    constructor(@inject(TYPES.TestController) private ctrl: TestController) {}

    rebuild(contexts: WorkspaceFolderContext[]): void {
        this.multi = contexts.length > 1;

        for (const folderContext of contexts) {
            folderContext.tree.setRootItems(undefined);
        }

        this.ctrl.items.replace([]);

        if (!this.multi) {
            return;
        }

        for (const folderContext of contexts) {
            this.attach(folderContext);
        }
    }

    sync(contexts: WorkspaceFolderContext[], added: WorkspaceFolderContext[]): boolean {
        if (contexts.length > 1 !== this.multi) {
            this.rebuild(contexts);
            return true;
        }

        if (this.multi) {
            for (const folderContext of added) {
                this.attach(folderContext);
            }
        }

        return false;
    }

    detach(key: string): void {
        this.ctrl.items.delete(`folder:${key}`);
    }

    clear(): void {
        this.multi = false;
        this.ctrl.items.replace([]);
    }

    private attach(folderContext: WorkspaceFolderContext): void {
        this.ctrl.items.add(folderContext.tree.createFolderRoot(folderContext.folder));
    }
}
