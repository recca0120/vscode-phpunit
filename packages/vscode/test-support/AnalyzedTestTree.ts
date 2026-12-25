import type { TestIndex, TestStarted, TestSuites } from '@vscode-phpunit/phpunit';
import type { TestController, TestItem } from 'vscode';
import type { URI } from 'vscode-uri';
import { TestTree } from '../src/TestTree/TestTree';

export class AnalyzedTestTree extends TestTree {
    constructor(
        ctrl: TestController,
        project: TestSuites,
        private readonly analysis: TestIndex,
    ) {
        super(ctrl, project);
    }

    async add(uri: URI) {
        this.show(uri, await this.analysis.add(uri));
    }

    async update(uri: URI) {
        const result = await this.analysis.update(uri);
        this.show(uri, result);
        return result;
    }

    async remove(uri: URI) {
        const change = await this.analysis.remove(uri);
        this.show(uri, change);
        return change.deleted.find((file) => file.uri.toString() === uri.toString());
    }

    addDatasetChild(result: TestStarted): TestItem | undefined {
        const added = this.analysis.addDatasetChild(result);

        return added && this.addDataset(added.parentId, added.childDef);
    }

    override takeNewDataset(result: TestStarted): TestItem | undefined {
        this.addDatasetChild(result);

        return super.takeNewDataset(result);
    }

    override clear() {
        super.clear();
        this.analysis.clear();
    }
}
