import { access } from 'node:fs/promises';
import {
    ComposerAutoload,
    type Configuration,
    createDefaultAstParser,
    type IndexChange,
    Mode,
    PHPUnitXML,
    TestCommand,
    TestIndex,
    TestParser,
    XmlParseError,
} from '@vscode-phpunit/phpunit';
import type { CancellationToken, Disposable } from 'vscode-languageserver';
import { URI } from 'vscode-uri';
import { DatasetCollector } from './DatasetCollector';
import type { EditedDocuments } from './EditedDocuments';
import type { Editor } from './Editor';
import { ProjectFiles } from './ProjectFiles';
import type { RunParams, RunResult } from './protocol';
import { RunExecutor } from './RunExecutor';

const CONFIGURATION_SETTLE_MS = 500;

export class Project {
    private readonly root: string;
    private readonly phpUnitXML = new PHPUnitXML();
    private readonly autoload = new ComposerAutoload(() => this.phpUnitXML.root());
    private readonly index: TestIndex;
    private loading?: Promise<ProjectFiles>;
    private lastReload: Promise<void> = Promise.resolve();
    private reloadTimer?: ReturnType<typeof setTimeout>;
    private watching?: Disposable;
    private closed = false;

    constructor(
        private readonly folder: string,
        private readonly editor: Editor,
        documents: EditedDocuments,
    ) {
        this.root = URI.parse(folder).fsPath;
        const parser = new TestParser(this.phpUnitXML, createDefaultAstParser(), documents.read);
        this.index = new TestIndex(this.phpUnitXML, parser, this.autoload);
    }

    contains(uri: string): boolean {
        const folder = this.folder.replace(/\/+$/, '');

        return uri === folder || uri.startsWith(`${folder}/`);
    }

    async list(uris: URI[]): Promise<void> {
        await this.load();
        await Promise.all(uris.map((uri) => this.change(uri, () => this.index.add(uri))));
    }

    async edit(uri: URI): Promise<void> {
        const deleted = await access(uri.fsPath).then(
            () => false,
            () => true,
        );
        await this.change(uri, () => (deleted ? this.index.remove(uri) : this.index.update(uri)));
    }

    async save(uri: URI): Promise<void> {
        const files = await this.load();
        if (files.isSource(uri)) {
            await this.change(uri, () => this.index.update(uri), true);
        }
        if (files.isConfiguration(uri)) {
            this.reloadOnceSettled();
        }
    }

    async delete(uri: URI): Promise<void> {
        const files = await this.load();
        if (files.isSource(uri)) {
            await this.change(uri, () => this.index.remove(uri));
        }
        if (files.isConfiguration(uri)) {
            this.reloadOnceSettled();
        }
    }

    reload(): Promise<void> {
        const reloaded = this.lastReload.then(() => this.listEverything());
        this.lastReload = reloaded.catch(() => {});

        return reloaded;
    }

    async debugPort(launch: RunParams['launch']): Promise<number | undefined> {
        return (await this.command('debug', launch)).debug()?.port;
    }

    async run(
        { run, mode, launch, tests, knownTestIds }: RunParams,
        cancellation: CancellationToken,
    ): Promise<RunResult> {
        const command = await this.command(mode, launch);

        const datasets = new DatasetCollector(this.index, (parentId, test) =>
            this.editor.showAddedTest({ folder: this.folder, parentId, test }),
        );
        const runExecutor = new RunExecutor(command, datasets, (reported) =>
            this.editor.reportRun({ run, reported }),
        );

        const coverage = await runExecutor.start(
            {
                tests: tests?.map((test) => ({
                    ...test,
                    reportedName: this.index.definitionOf(test.id)?.reportedName,
                })),
                knownTestIds,
            },
            cancellation,
        );

        return { coverage, notRunByOnly: this.notRunByOnly(knownTestIds) };
    }

    close(): void {
        this.closed = true;
        clearTimeout(this.reloadTimer);
        this.watching?.dispose();
        this.watching = undefined;
    }

    private notRunByOnly(ids: string[]): string[] {
        const queued = ids.flatMap((id) => this.index.definitionOf(id) ?? []);

        return this.index.notRunByOnly(queued).map(({ id }) => id);
    }

    private async command(
        mode: RunParams['mode'],
        launch: RunParams['launch'],
    ): Promise<TestCommand> {
        await this.load().catch((error) => this.editor.logError(error));

        return TestCommand.create(await this.editor.configurationOf(this.folder), {
            cwd: this.phpUnitXML.root() || this.root,
            folder: this.root,
            mode: mode && Mode[mode],
            launch,
        });
    }

    private async change(
        uri: URI,
        update: () => Promise<IndexChange>,
        saved = false,
    ): Promise<void> {
        const files = await this.load();
        const { parsed, deleted } = await update();
        const changed = parsed.length + deleted.length > 0;
        if (!changed && !(saved && files.isTest(uri))) {
            return;
        }

        this.editor.showTests({
            folder: this.folder,
            uri: uri.toString(),
            saved,
            parsed: parsed.map((file) => ({ uri: file.uri.toString(), tests: file.tests })),
            deleted: deleted.map((file) => file.uri.toString()),
        });
    }

    private reloadOnceSettled(): void {
        clearTimeout(this.reloadTimer);
        if (this.closed) {
            return;
        }
        this.reloadTimer = setTimeout(() => {
            this.reload().catch((error) => this.editor.logError(error));
        }, CONFIGURATION_SETTLE_MS);
    }

    private async listEverything(): Promise<void> {
        const { folder } = this;
        this.editor.showLoading({ folder, loading: true });
        try {
            this.loading = undefined;
            const files = await this.load();
            const found = await this.editor.findFiles(files.include, files.exclude);
            await this.list(found.filter((uri) => this.contains(uri)).map((uri) => URI.parse(uri)));
            await this.watch(files);
        } finally {
            this.editor.showLoading({ folder, loading: false });
        }
    }

    private async watch(files: ProjectFiles): Promise<void> {
        this.watching?.dispose();
        this.watching = undefined;
        if (this.closed) {
            return;
        }

        const watching = await this.editor.watch(files.watched);
        if (this.closed) {
            watching.dispose();
            return;
        }
        this.watching = watching;
    }

    private load(): Promise<ProjectFiles> {
        if (!this.loading) {
            const loading = this.readConfiguration();
            loading.catch(() => {
                if (this.loading === loading) {
                    this.loading = undefined;
                }
            });
            this.loading = loading;
        }

        return this.loading;
    }

    private async readConfiguration(): Promise<ProjectFiles> {
        const configuration = await this.editor.configurationOf(this.folder);
        const error = await this.readPhpUnitXml(configuration);
        this.index.clear();
        this.editor.showProject({
            folder: this.folder,
            root: this.phpUnitXML.root(),
            testSuites: this.phpUnitXML.testSuiteNames().map((name) => ({
                name,
                directories: this.phpUnitXML.testSuiteDirectories(name),
            })),
            error,
        });

        return ProjectFiles.of(
            this.root,
            this.phpUnitXML,
            this.autoload,
            configuration.configurationFilesPattern(this.root),
        );
    }

    private async readPhpUnitXml(configuration: Configuration): Promise<string | undefined> {
        const file = await configuration.findConfigurationFile(this.root);
        if (!file) {
            this.phpUnitXML.unload().setRoot(this.root);
            return undefined;
        }

        try {
            await this.phpUnitXML.loadFile(file);
            return undefined;
        } catch (error) {
            if (!(error instanceof XmlParseError)) {
                throw error;
            }
            return `${file}:${error.line} ${error.message}`;
        }
    }
}
