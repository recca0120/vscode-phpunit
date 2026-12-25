import { URI } from 'vscode-uri';
import { ComposerAutoload } from '../Composer/ComposerAutoload';
import { datasetNaming } from '../Dataset/DatasetNaming';
import type { PHPUnitXML } from '../PHPUnitXML/PHPUnitXML';
import type { TestStarted } from '../TestOutput';
import type { ClassInfo } from '../TestParser/ClassInfo';
import type { TestParser } from '../TestParser/TestParser';
import { type TestDefinition, TestType } from '../types';
import { AncestorLoader } from './AncestorLoader';
import { ClassRegistry } from './ClassRegistry';
import { ExternalProviders, type TestFile } from './ExternalProviders';
import { type IndexChange, joinChanges, noChange } from './IndexChange';
import type { IndexedFile } from './IndexedFile';
import { IndexStore } from './IndexStore';
import { InheritanceResolver } from './InheritanceResolver';
import { notRunByOnly } from './notRunByOnly';
import { PhpFileReader } from './PhpFileReader';
import { ProviderFiles } from './ProviderFiles';
import { TestSuiteMatcher } from './TestSuiteMatcher';

export class TestIndex {
    private store = new IndexStore();
    private lastTask: Promise<unknown> = Promise.resolve();
    private classes = new ClassRegistry();
    private inheritance = new InheritanceResolver(this.classes);
    private ownTests = new Map<string, TestFile & { testsuite: string }>();
    private testSuiteMatcher: TestSuiteMatcher;
    private reader: PhpFileReader;
    private ancestors: AncestorLoader;
    private providerFiles: ProviderFiles;
    private providers: ExternalProviders;

    constructor(
        protected phpUnitXML: PHPUnitXML,
        testParser: TestParser,
        private autoload = new ComposerAutoload(() => phpUnitXML.root()),
    ) {
        this.testSuiteMatcher = new TestSuiteMatcher(phpUnitXML);
        this.reader = new PhpFileReader(phpUnitXML, testParser);
        this.ancestors = new AncestorLoader(this.classes, this.reader, autoload);
        this.providerFiles = new ProviderFiles(this.reader);
        this.providers = new ExternalProviders(this.classes, this.providerFiles, autoload);
    }

    get size() {
        return this.store.size;
    }

    async add(uri: URI): Promise<IndexChange> {
        if (this.has(uri) || !this.testSuiteMatcher.testsuiteOf(uri)) {
            return this.enqueue(() => this.indexNewFile(uri));
        }

        this.reader.readAhead(uri.fsPath);
        return this.enqueue(() => this.indexNewFile(uri)).finally(() =>
            this.reader.forget(uri.fsPath),
        );
    }

    async update(uri: URI): Promise<IndexChange> {
        return this.enqueue(() => this.indexFile(uri));
    }

    async remove(uri: URI): Promise<IndexChange> {
        return this.enqueue(async () => {
            this.providerFiles.forgetInside(uri.fsPath);
            const deleted = this.removeFiles(uri);
            const removedClasses = this.classes.unregisterPath(uri.fsPath);

            return joinChanges(
                { parsed: [], deleted },
                await this.refreshDependents(
                    uri,
                    removedClasses,
                    this.providerFiles.usersInside(uri.fsPath),
                ),
            );
        });
    }

    clear(): void {
        this.store.clear();
        this.ownTests.clear();
        this.testSuiteMatcher.reset();
        this.classes.clear();
        this.autoload.clear();
        this.providerFiles.clear();
        this.reader.startAgain();
    }

    has(uri: URI) {
        return this.find(uri) !== undefined;
    }

    find(uri: URI): IndexedFile<TestDefinition> | undefined {
        return this.store.find(uri);
    }

    files() {
        return this.store.files();
    }

    notRunByOnly(queued: TestDefinition[]): TestDefinition[] {
        return notRunByOnly(queued, (file) => this.find(URI.file(file))?.tests ?? []);
    }

    addDatasetChild(
        result: TestStarted,
    ): { parentId: string; childDef: TestDefinition } | undefined {
        if (!result.id) {
            return undefined;
        }

        const { parentId } = datasetNaming.parse(result.id);
        const parentDef = this.store.getDefinition(parentId);
        if (!parentDef) {
            return undefined;
        }

        const childDef =
            datasetNaming.fromTestOutput(parentDef, result.id) ??
            datasetNaming.fromTestOutput(parentDef, result.name);
        if (!childDef || this.store.hasDefinition(childDef.id)) {
            return undefined;
        }

        this.store.addDefinition(childDef.id, childDef);
        return { parentId, childDef };
    }

    rememberReportedName({ id, name }: TestStarted): void {
        const definition = this.store.getDefinition(id);
        if (definition?.type === TestType.dataset) {
            definition.reportedName = name;
        }
    }

    definitionOf(id: string): TestDefinition | undefined {
        return this.store.getDefinition(id);
    }

    private enqueue(task: () => Promise<IndexChange>): Promise<IndexChange> {
        const change = this.lastTask.then(task);
        this.lastTask = change.catch(() => {});

        return change;
    }

    private async indexNewFile(uri: URI): Promise<IndexChange> {
        return this.has(uri) ? noChange() : this.indexFile(uri);
    }

    private async indexFile(uri: URI): Promise<IndexChange> {
        this.providerFiles.forget(uri.fsPath);
        const testsuite = this.testSuiteMatcher.testsuiteOf(uri);
        if (testsuite) {
            return this.indexTestFile(uri, testsuite);
        }

        return (await this.isSupportFile(uri)) ? this.indexSupportFile(uri) : noChange();
    }

    private async indexTestFile(uri: URI, testsuite: string): Promise<IndexChange> {
        const oldClasses = this.classes.unregisterFile(uri.fsPath);
        this.store.defineTestsuites(this.phpUnitXML.testSuites().map(({ name }) => name));
        const tests = await this.parseTests(uri, testsuite);

        return joinChanges(
            this.storeTests(testsuite, uri, tests),
            await this.refreshDependents(uri, oldClasses),
        );
    }

    private async indexSupportFile(uri: URI): Promise<IndexChange> {
        const oldClasses = this.classes.unregisterFile(uri.fsPath);
        const parseResult = await this.reader.read(uri.fsPath);
        if (parseResult) {
            await this.ancestors.register(parseResult);
        }

        return this.refreshDependents(uri, oldClasses);
    }

    private async isSupportFile(uri: URI): Promise<boolean> {
        return (
            this.testSuiteMatcher.isInTestsuiteDirectory(uri) ||
            this.classes.declaredIn(uri.fsPath).length > 0 ||
            this.providerFiles.usersOf(uri.fsPath).length > 0 ||
            (await this.ancestors.isWaitingFor(uri.fsPath))
        );
    }

    private async parseTests(uri: URI, testsuite: string): Promise<TestDefinition[]> {
        const parseResult = await this.reader.read(uri.fsPath, testsuite);
        if (!parseResult) {
            this.forgetTests(uri);
            return [];
        }

        const { tests, includes = [] } = parseResult;
        const own = { testsuite, path: uri.fsPath, tests, includes };
        this.ownTests.set(uri.toString(), own);
        await this.ancestors.register(parseResult);

        return this.resolveTests(own);
    }

    private async resolveTests(file: TestFile): Promise<TestDefinition[]> {
        return this.inheritance.resolve(await this.providers.addDatasets(file));
    }

    private forgetTests(uri: URI): void {
        this.ownTests.delete(uri.toString());
        this.providerFiles.releaseUser(uri.fsPath);
    }

    private storeTests(testsuite: string, uri: URI, tests: TestDefinition[]): IndexChange {
        if (tests.length > 0) {
            this.store.set(testsuite, uri, tests);
            return { parsed: [{ uri, tests }], deleted: [] };
        }

        const oldFile = this.store.find(uri);
        this.store.remove(uri);

        return { parsed: [], deleted: oldFile ? [oldFile] : [] };
    }

    private async refreshDependents(
        uri: URI,
        oldClasses: ClassInfo[],
        providerUsers = this.providerFiles.usersOf(uri.fsPath),
    ): Promise<IndexChange> {
        const parents = [...oldClasses, ...this.classes.declaredIn(uri.fsPath)];
        const files = new Set([
            ...this.classes.dependentsOf(parents).map((child) => child.uri),
            ...providerUsers,
        ]);
        files.delete(uri.fsPath);

        const changes: IndexChange[] = [];
        for (const file of files) {
            changes.push(await this.refreshFile(URI.file(file)));
        }

        return joinChanges(...changes);
    }

    private async refreshFile(uri: URI): Promise<IndexChange> {
        const own = this.ownTests.get(uri.toString());
        if (own) {
            return this.storeTests(own.testsuite, uri, await this.resolveTests(own));
        }

        const testsuite = this.testSuiteMatcher.testsuiteOf(uri);
        if (!testsuite) {
            return noChange();
        }

        return this.storeTests(testsuite, uri, await this.parseTests(uri, testsuite));
    }

    private removeFiles(uri: URI): IndexedFile<TestDefinition>[] {
        const file = this.store.find(uri);
        const removed = file ? [file] : this.filesInFolder(uri);
        for (const { uri: removedUri } of removed) {
            this.store.remove(removedUri);
            this.forgetTests(removedUri);
        }

        return removed;
    }

    private filesInFolder(uri: URI): IndexedFile<TestDefinition>[] {
        const folder = `${uri.toString().replace(/\/$/, '')}/`;

        return [...this.files()].filter((file) => file.uri.toString().startsWith(folder));
    }
}
