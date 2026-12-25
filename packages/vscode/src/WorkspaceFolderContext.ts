import { PHPUnitXML } from '@vscode-phpunit/phpunit';
import type { Container } from 'inversify';
import type { EventEmitter, TestController, Uri, WorkspaceFolder } from 'vscode';
import { Configuration } from './Configuration';
import { ContinuousRunManager, RunHandler } from './Run';
import { TYPES } from './symbols';
import { TestFileDiscovery, TestFileWatcher } from './TestDiscovery';
import { TestTree } from './TestTree';

export class WorkspaceFolderContext {
    constructor(private readonly container: Container) {}

    get folder(): WorkspaceFolder {
        return this.container.get<WorkspaceFolder>(TYPES.WorkspaceFolder);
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

    get continuousRunManager(): ContinuousRunManager {
        return this.container.get(ContinuousRunManager);
    }

    get runHandler(): RunHandler {
        return this.container.get(RunHandler);
    }

    attach(ctrl: TestController, multiRoot: boolean): void {
        this.tree.showAtRoot();

        if (multiRoot) {
            ctrl.items.add(this.tree.createFolderRoot(this.folder));
        }
    }

    detach(): void {
        this.tree.removeFolderRoot();
    }

    dispose(): void {
        this.watcher.dispose();
        this.tree.clear();
        this.fileChanged.dispose();
    }
}
