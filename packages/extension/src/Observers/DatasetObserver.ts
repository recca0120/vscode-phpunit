import type {
    TestRunnerObserver,
    TestStarted,
    TestSuiteFinished,
    TestSuiteStarted,
} from '@vscode-phpunit/phpunit';
import type { TestItem } from 'vscode';
import type { TestTree } from '../TestTree/TestTree';

const isSuiteOfOneTest = (id?: string): id is string => !!id?.includes('::');

export class DatasetObserver implements TestRunnerObserver {
    private readonly openSuites = new Map<number, TestSuiteStarted>();

    constructor(
        private testTree: TestTree,
        private testItemById: Map<string, TestItem>,
    ) {}

    testSuiteStarted(result: TestSuiteStarted): void {
        this.openSuites.set(result.flowId, result);
    }

    testStarted(result: TestStarted): void {
        const child = this.testTree.addDatasetChild(result);
        if (child) {
            this.testItemById.set(child.id, child);
        }
        this.testTree.rememberReportedName(result);
        this.matchSuiteToParent(result);
    }

    testSuiteFinished(result: TestSuiteFinished): void {
        this.openSuites.delete(result.flowId);
    }

    private matchSuiteToParent(result: TestStarted): void {
        const suiteId = this.openSuites.get(result.flowId)?.id;
        if (!isSuiteOfOneTest(suiteId) || this.testItemById.has(suiteId)) {
            return;
        }

        const parent = this.testItemById.get(result.id)?.parent;
        if (parent && this.testItemById.get(parent.id) === parent) {
            this.testItemById.set(suiteId, parent);
        }
    }
}
