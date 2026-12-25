import * as vscode from 'vscode';

export const EXTENSION_ID = 'recca0120.vscode-phpunit';

export interface ExtensionApi {
    testController: vscode.TestController;
    testRunProfile: vscode.TestRunProfile;
    onDidReload: vscode.Event<void>;
    languageClient: {
        readonly serverName: string | undefined;
        isRunning(): boolean;
        stop(): Promise<void>;
    };
}

export async function activateExtension(): Promise<ExtensionApi> {
    const ext = vscode.extensions.getExtension<ExtensionApi>(EXTENSION_ID);
    if (!ext) {
        throw new Error(`Extension ${EXTENSION_ID} not found`);
    }
    if (!ext.isActive) {
        return ext.activate();
    }
    return ext.exports;
}

export function findTestItem(
    items: vscode.TestItemCollection,
    id: string,
): vscode.TestItem | undefined {
    for (const [, item] of items) {
        if (item.id === id) {
            return item;
        }
        const child = findTestItem(item.children, id);
        if (child) {
            return child;
        }
    }
    return undefined;
}

export function countTestItems(items: vscode.TestItemCollection): number {
    let sum = 0;
    for (const [, item] of items) {
        sum += countTestItems(item.children);
    }
    sum += items.size;
    return sum;
}

export async function waitForTestItems(
    ctrl: vscode.TestController,
    minCount: number,
    timeout = 30_000,
): Promise<void> {
    const start = Date.now();
    while (Date.now() - start < timeout) {
        if (countTestItems(ctrl.items) >= minCount) {
            return;
        }
        await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error(
        `Timed out waiting for ${minCount} test items (got ${countTestItems(ctrl.items)})`,
    );
}

export function collectTestItemIds(items: vscode.TestItemCollection): string[] {
    const ids: string[] = [];
    items.forEach((item: vscode.TestItem) => {
        ids.push(item.id);
        ids.push(...collectTestItemIds(item.children));
    });
    return ids;
}

export async function waitUntil(
    condition: () => boolean,
    message: string,
    timeout = 10_000,
): Promise<void> {
    const start = Date.now();
    while (Date.now() - start < timeout) {
        if (condition()) {
            return;
        }
        await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error(`Timed out waiting until ${message}`);
}

export interface RecordedTestRun {
    passed: number;
    passedIds: string[];
    failed: number;
    failedIds: string[];
    erroredIds: string[];
    skipped: number;
    skippedIds: string[];
    messages: Map<string, string>;
    failureLocations: Map<string, { file: string; line: number }>;
    ended: boolean;
    request: vscode.TestRunRequest;
    run: vscode.TestRun;
    coverage: vscode.FileCoverage[];
}

export function recordTestRuns(ctrl: vscode.TestController) {
    const runs: RecordedTestRun[] = [];
    const createTestRun = ctrl.createTestRun;
    ctrl.createTestRun = (...args: Parameters<vscode.TestController['createTestRun']>) => {
        const run = createTestRun.apply(ctrl, args);
        const recorded: RecordedTestRun = {
            passed: 0,
            passedIds: [],
            failed: 0,
            failedIds: [],
            erroredIds: [],
            skipped: 0,
            skippedIds: [],
            messages: new Map(),
            failureLocations: new Map(),
            ended: false,
            request: args[0],
            run,
            coverage: [],
        };
        runs.push(recorded);
        const rememberFailure = (
            item: vscode.TestItem,
            message: vscode.TestMessage | readonly vscode.TestMessage[],
        ) => {
            const text = [message]
                .flat()
                .map((each) => (each as vscode.TestMessage).message)
                .join('\n');
            if (text) {
                recorded.messages.set(item.id, text);
            }
            const location = ([message].flat() as vscode.TestMessage[])[0]?.location;
            if (location) {
                recorded.failureLocations.set(item.id, {
                    file: location.uri.toString(),
                    line: location.range.start.line,
                });
            }
        };
        const { passed, failed, errored, skipped, end, addCoverage } = run;
        run.passed = (...a) => {
            recorded.passed++;
            recorded.passedIds.push(a[0].id);
            passed.apply(run, a);
        };
        run.failed = (...a) => {
            recorded.failed++;
            recorded.failedIds.push(a[0].id);
            rememberFailure(a[0], a[1]);
            failed.apply(run, a);
        };
        run.errored = (...a) => {
            recorded.failed++;
            recorded.erroredIds.push(a[0].id);
            rememberFailure(a[0], a[1]);
            errored.apply(run, a);
        };
        run.addCoverage = (fileCoverage) => {
            recorded.coverage.push(fileCoverage);
            addCoverage.apply(run, [fileCoverage]);
        };
        run.skipped = (...a) => {
            recorded.skipped++;
            recorded.skippedIds.push(a[0].id);
            skipped.apply(run, a);
        };
        run.end = () => {
            recorded.ended = true;
            end.apply(run);
        };
        return run;
    };

    return {
        runs,
        restore: () => {
            ctrl.createTestRun = createTestRun;
        },
    };
}
