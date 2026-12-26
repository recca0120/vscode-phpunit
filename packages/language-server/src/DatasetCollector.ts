import type { RunObserver, TestDefinition, TestIndex, TestStarted } from '@vscode-phpunit/phpunit';

export class DatasetCollector implements RunObserver {
    constructor(
        private readonly index: TestIndex,
        private readonly announce: (parentId: string, test: TestDefinition) => void,
    ) {}

    testStarted(result: TestStarted): void {
        const added = this.index.addDatasetChild(result);
        if (added) {
            this.announce(added.parentId, added.childDef);
        }
        this.index.rememberReportedName(result);
    }
}
