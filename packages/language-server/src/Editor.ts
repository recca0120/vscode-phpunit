import { Configuration } from '@vscode-phpunit/phpunit';
import {
    type Connection,
    DidChangeWatchedFilesNotification,
    type Disposable,
} from 'vscode-languageserver';
import {
    DidChangeLoadingNotification,
    DidChangeProjectNotification,
    DidChangeTestsNotification,
    type FilePattern,
    FindFilesRequest,
    type LoadingParams,
    type ProjectParams,
    type TestsParams,
} from './protocol';

export class Editor {
    constructor(private readonly connection: Connection) {}

    async configurationOf(folder: string): Promise<Configuration> {
        const args = await this.connection.workspace.getConfiguration({
            scopeUri: folder,
            section: 'phpunit.args',
        });

        return new Configuration(args ? { args } : {});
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

    showLoading(loading: LoadingParams): void {
        this.notify(this.connection.sendNotification(DidChangeLoadingNotification, loading));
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
