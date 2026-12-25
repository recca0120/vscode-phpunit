import { BinaryDetector, Configuration } from '@vscode-phpunit/phpunit';
import {
    type Connection,
    DidChangeWatchedFilesNotification,
    type Disposable,
} from 'vscode-languageserver';
import { URI } from 'vscode-uri';
import {
    type AddedTestParams,
    DidAddTestNotification,
    DidChangeLoadingNotification,
    DidChangeProjectNotification,
    DidChangeTestsNotification,
    DidReportRunNotification,
    type FilePattern,
    FindFilesRequest,
    type LoadingParams,
    type ProjectParams,
    type RunReportParams,
    type TestsParams,
} from './protocol';

const SETTINGS = ['args', 'command', 'environment', 'paths', 'php', 'phpunit', 'xdebugPort'];

export class Editor {
    constructor(private readonly connection: Connection) {}

    async configurationOf(folder: string): Promise<Configuration> {
        const values: unknown[] = await this.connection.workspace.getConfiguration(
            SETTINGS.map((name) => ({ scopeUri: folder, section: `phpunit.${name}` })),
        );
        const settings = SETTINGS.map((name, index): [string, unknown] => [name, values[index]]);

        return new Configuration(
            new Map(settings.filter(([, value]) => value !== null && value !== undefined)),
            new BinaryDetector(URI.parse(folder).fsPath),
        );
    }

    findFiles(include: FilePattern, exclude: FilePattern): Promise<string[]> {
        return this.connection.sendRequest(FindFilesRequest, { include, exclude });
    }

    watch(patterns: FilePattern[]): Promise<Disposable> {
        return this.connection.client.register(DidChangeWatchedFilesNotification.type, {
            watchers: patterns.map((globPattern) => ({ globPattern })),
        });
    }

    showProject(project: ProjectParams): void {
        this.notify(this.connection.sendNotification(DidChangeProjectNotification, project));
    }

    showTests(tests: TestsParams): void {
        this.notify(this.connection.sendNotification(DidChangeTestsNotification, tests));
    }

    showAddedTest(added: AddedTestParams): void {
        this.notify(this.connection.sendNotification(DidAddTestNotification, added));
    }

    showLoading(loading: LoadingParams): void {
        this.notify(this.connection.sendNotification(DidChangeLoadingNotification, loading));
    }

    reportRun(report: RunReportParams): void {
        this.notify(this.connection.sendNotification(DidReportRunNotification, report));
    }

    logError(error: unknown): void {
        this.connection.console.error(
            error instanceof Error ? (error.stack ?? error.message) : String(error),
        );
    }

    private notify(sent: Promise<void>): void {
        sent.catch(() => {});
    }
}
