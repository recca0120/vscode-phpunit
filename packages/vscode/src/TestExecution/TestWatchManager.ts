import { inject, injectable } from 'inversify';
import {
    type CancellationToken,
    type EventEmitter,
    l10n,
    type TestItem,
    type TestRunProfile,
    TestRunRequest,
    type Uri,
    window,
} from 'vscode';
import { TestTree } from '../TestTree';
import { TYPES } from '../types';
import { TestRunHandler } from './TestRunHandler';

@injectable()
export class TestWatchManager {
    private watchAllProfile: TestRunProfile | undefined;
    private isWatchingAll = false;
    private watchingTests = new Map<TestItem, TestRunProfile | undefined>();
    private pendingRun = Promise.resolve();

    constructor(
        @inject(TestRunHandler) private handler: TestRunHandler,
        @inject(TestTree) private testTree: TestTree,
        @inject(TYPES.FileChangedEmitter) private fileChangedEmitter: EventEmitter<Uri>,
    ) {}

    handleContinuousRun(request: TestRunRequest, cancellation: CancellationToken): void {
        if (request.include === undefined) {
            this.isWatchingAll = true;
            this.watchAllProfile = request.profile;
            cancellation.onCancellationRequested(() => {
                this.isWatchingAll = false;
                this.watchAllProfile = undefined;
            });
            return;
        }

        for (const testItem of request.include) {
            this.watchingTests.set(testItem, request.profile);
        }
        const include = request.include;
        cancellation.onCancellationRequested(() => {
            for (const testItem of include) {
                this.watchingTests.delete(testItem);
            }
        });
    }

    setupFileChangeListener(): void {
        this.fileChangedEmitter.event((uri) => {
            const request = this.buildRequest(uri);
            if (!request) {
                return;
            }

            this.pendingRun = this.pendingRun
                .then(() => this.handler.startTestRun(request))
                .catch((err) => {
                    const message = err instanceof Error ? err.message : String(err);
                    window.showErrorMessage(
                        l10n.t('PHPUnit: Failed to run continuous tests: {0}', message),
                    );
                });
        });
    }

    private buildRequest(uri: Uri): TestRunRequest | undefined {
        if (this.isWatchingAll) {
            return new TestRunRequest(undefined, undefined, this.watchAllProfile, true);
        }

        const include = new Set<TestItem>();
        let profile: TestRunProfile | undefined;
        for (const [testItem, thisProfile] of this.watchingTests) {
            for (const covered of this.testTree.itemsInFileCoveredBy(testItem, uri)) {
                include.add(covered);
                profile = thisProfile;
            }
        }

        return include.size > 0
            ? new TestRunRequest([...include], undefined, profile, true)
            : undefined;
    }
}
