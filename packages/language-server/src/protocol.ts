import type { TestDefinition } from '@vscode-phpunit/phpunit';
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

export type LoadingParams = { folder: string; loading: boolean };

export type ListFilesParams = { folder: string; uris: string[] };

export type ReloadParams = { folder: string };

export type FindFilesParams = { include: FilePattern; exclude: FilePattern };

export const DidChangeProjectNotification = new NotificationType<ProjectParams>(
    'phpunit/didChangeProject',
);

export const DidChangeTestsNotification = new NotificationType<TestsParams>(
    'phpunit/didChangeTests',
);

export const DidChangeLoadingNotification = new NotificationType<LoadingParams>(
    'phpunit/didChangeLoading',
);

export const ListFilesRequest = new RequestType<ListFilesParams, null, void>('phpunit/listFiles');

export const ReloadRequest = new RequestType<ReloadParams, null, void>('phpunit/reload');

export const FindFilesRequest = new RequestType<FindFilesParams, string[], void>(
    'phpunit/findFiles',
);
