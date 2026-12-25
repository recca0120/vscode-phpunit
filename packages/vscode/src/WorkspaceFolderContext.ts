import type { Container } from 'inversify';
import type { ProjectParams, TestsParams } from 'phpunit-language-server/protocol';
import {
    type EventEmitter,
    type TestController,
    type Uri,
    type WorkspaceFolder,
    window,
} from 'vscode';
import { URI } from 'vscode-uri';
import { Configuration } from './Configuration';
import { ProjectInfo } from './ProjectInfo';
import { TYPES } from './symbols';
import { ContinuousRunManager, RunHandler } from './TestExecution';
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

    get project(): ProjectInfo {
        return this.container.get(ProjectInfo);
    }

    get tree(): TestTree {
        return this.container.get(TestTree);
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

    showProject(project: ProjectParams): void {
        this.project.update(project);
        this.tree.clear();
        if (!this.tree.markError(project.error) && project.error) {
            window.showErrorMessage(`PHPUnit: ${project.error}`);
        }
    }

    showTests({ uri, saved, parsed, deleted }: TestsParams): void {
        const changed = URI.parse(uri);
        this.tree.show(changed, {
            parsed: parsed.map((file) => ({ uri: URI.parse(file.uri), tests: file.tests })),
            deleted: deleted.map((file) => ({ uri: URI.parse(file) })),
        });
        if (saved) {
            this.fileChanged.fire(changed);
        }
    }

    dispose(): void {
        this.tree.clear();
        this.fileChanged.dispose();
    }
}
