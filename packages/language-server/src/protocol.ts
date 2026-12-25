import type {
    EventResultMap,
    FileCoverageData,
    Mode,
    TeamcityEvent,
    TestDefinition,
    TestRunnerEvent,
} from '@vscode-phpunit/phpunit';
import { NotificationType, RequestType } from 'vscode-languageserver-protocol';

export type FilePattern = { baseUri: string; pattern: string };

export type ProjectParams = {
    folder: string;
    root: string;
    testSuites: { name: string; directories: string[] }[];
    error?: string;
};

export type TestsParams = {
    folder: string;
    uri: string;
    saved: boolean;
    parsed: { uri: string; tests: TestDefinition[] }[];
    deleted: string[];
};

export type AddedTestParams = { folder: string; parentId: string; test: TestDefinition };

export type LoadingParams = { folder: string; loading: boolean };

export type ListFilesParams = { folder: string; uris: string[] };

export type ReloadParams = { folder: string };

export type FindFilesParams = { include: FilePattern; exclude: FilePattern };

export type DebugPortParams = { folder: string; launch?: { port?: number } };

export type DebugPortResult = { port?: number };

export type RunParams = {
    folder: string;
    run: string;
    tests?: TestDefinition[];
    knownTestIds: string[];
    mode?: `${Mode}`;
    launch?: { port?: number };
};

export type RunResult = { coverage: FileCoverageData[]; notRunByOnly: string[] };

type RunEventResults = Pick<
    EventResultMap,
    TestRunnerEvent.line | TestRunnerEvent.error | TestRunnerEvent.close | TeamcityEvent
> & { [TestRunnerEvent.run]: string };

export type RunEvent = {
    [K in keyof RunEventResults]: { event: K; result: RunEventResults[K] };
}[keyof RunEventResults];

export type RunReportParams = { run: string; reported: RunEvent };

export const DidChangeProjectNotification = new NotificationType<ProjectParams>(
    'phpunit/didChangeProject',
);

export const DidChangeTestsNotification = new NotificationType<TestsParams>(
    'phpunit/didChangeTests',
);

export const DidAddTestNotification = new NotificationType<AddedTestParams>('phpunit/didAddTest');

export const DidChangeLoadingNotification = new NotificationType<LoadingParams>(
    'phpunit/didChangeLoading',
);

export const DidReportRunNotification = new NotificationType<RunReportParams>(
    'phpunit/didReportRun',
);

export const ListFilesRequest = new RequestType<ListFilesParams, null, void>('phpunit/listFiles');

export const ReloadRequest = new RequestType<ReloadParams, null, void>('phpunit/reload');

export const DebugPortRequest = new RequestType<DebugPortParams, DebugPortResult, void>(
    'phpunit/debugPort',
);

export const RunRequest = new RequestType<RunParams, RunResult, void>('phpunit/run');

export const FindFilesRequest = new RequestType<FindFilesParams, string[], void>(
    'phpunit/findFiles',
);
