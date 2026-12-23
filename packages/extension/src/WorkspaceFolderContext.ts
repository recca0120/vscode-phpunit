import { PHPUnitXML } from '@vscode-phpunit/phpunit';
import type { Container } from 'inversify';
import type { EventEmitter, TestController, Uri, WorkspaceFolder } from 'vscode';
import { Configuration } from './Configuration';
import { TestFileDiscovery, TestFileWatcher } from './TestDiscovery';
import { TestRunHandler, TestWatchManager } from './TestExecution';
import { TestTree } from './TestTree';
import { TYPES } from './types';

export class WorkspaceFolderContext {
    constructor(private readonly container: Container) {}

    get folder(): WorkspaceFolder {
        return this.container.get<WorkspaceFolder>(TYPES.WorkspaceFolder);
    }

    get key(): string {
        return this.folder.uri.toString();
    }

    get fileChanged(): EventEmitter<Uri> {
        return this.container.get<EventEmitter<Uri>>(TYPES.FileChangedEmitter);
    }

    get configuration(): Configuration {
        return this.container.get(Configuration);
    }

    get phpUnitXML(): PHPUnitXML {
        return this.container.get(PHPUnitXML);
    }

    get tree(): TestTree {
        return this.container.get(TestTree);
    }

    get discovery(): TestFileDiscovery {
        return this.container.get(TestFileDiscovery);
    }

    get watcher(): TestFileWatcher {
        return this.container.get(TestFileWatcher);
    }

    get watchManager(): TestWatchManager {
        return this.container.get(TestWatchManager);
    }

    get runHandler(): TestRunHandler {
        return this.container.get(TestRunHandler);
    }

    attach(ctrl: TestController, multiRoot: boolean): void {
        this.tree.removeFolderRoot();

        if (multiRoot) {
            ctrl.items.add(this.tree.createFolderRoot(this.folder));
        }
    }

    detach(ctrl: TestController): void {
        ctrl.items.delete(`folder:${this.key}`);
    }

    dispose(): void {
        this.watcher.dispose();
        this.tree.clear();
        this.fileChanged.dispose();
    }
}
