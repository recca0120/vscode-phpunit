import { inject, injectable } from 'inversify';
import {
    type CancellationToken,
    type EventEmitter,
    type TestItem,
    type TestRunProfile,
    TestRunRequest,
    type Uri,
    window,
} from 'vscode';
import { errorMessageOf } from '../errorMessageOf';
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
                .catch((error) => {
                    window.showErrorMessage(
                        `PHPUnit: Failed to run continuous tests: ${errorMessageOf(error)}`,
                    );
                });
        });
    }

    private buildRequest(uri: Uri): TestRunRequest | undefined {
        if (this.isWatchingAll) {
            return new TestRunRequest(undefined, undefined, this.watchAllProfile, true);
        }

        const include: TestItem[] = [];
        let profile: TestRunProfile | undefined;
        for (const [testItem, thisProfile] of this.watchingTests) {
            if (testItem.uri?.toString() === uri.toString()) {
                include.push(...this.testTree.itemsInFile(testItem.uri));
                profile = thisProfile;
            }
        }

        return include.length ? new TestRunRequest(include, undefined, profile, true) : undefined;
    }
}
