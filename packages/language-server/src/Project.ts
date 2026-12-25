import {
    ComposerAutoload,
    type Configuration,
    createDefaultAstParser,
    type IndexChange,
    PHPUnitXML,
    TestIndex,
    TestParser,
    XmlParseError,
} from '@vscode-phpunit/phpunit';
import type { Disposable } from 'vscode-languageserver';
import { URI } from 'vscode-uri';
import type { EditedDocuments } from './EditedDocuments';
import type { Editor } from './Editor';
import { ProjectFiles } from './ProjectFiles';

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

    edit(uri: URI): Promise<void> {
        return this.change(uri, () => this.index.update(uri));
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

    close(): void {
        this.closed = true;
        clearTimeout(this.reloadTimer);
        this.watching?.dispose();
        this.watching = undefined;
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
            await this.listFound(await this.editor.findFiles(files.include, files.exclude));
            await this.watch(files);
        } finally {
            this.editor.showLoading({ folder, loading: false });
        }
    }

    private async listFound(uris: string[]): Promise<void> {
        const found = new Set(uris.filter((uri) => this.contains(uri)));
        const gone = [...this.index.files()].filter(({ uri }) => !found.has(uri.toString()));

        await Promise.all([
            ...gone.map(({ uri }) => this.change(uri, () => this.index.remove(uri))),
            this.list([...found].map((uri) => URI.parse(uri))),
        ]);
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
