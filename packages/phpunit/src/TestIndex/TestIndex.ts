import { URI } from 'vscode-uri';
import { ComposerAutoload } from '../Composer/ComposerAutoload';
import { datasetNaming } from '../Dataset/DatasetNaming';
import type { PHPUnitXML } from '../PHPUnitXML/PHPUnitXML';
import type { TestStarted } from '../TestOutput';
import type { ClassInfo } from '../TestParser/ClassInfo';
import type { TestParser } from '../TestParser/TestParser';
import type { TestDefinition } from '../types';
import { AncestorLoader } from './AncestorLoader';
import { ClassRegistry } from './ClassRegistry';
import type { IndexChange } from './IndexChange';
import type { IndexedFile } from './IndexedFile';
import { IndexStore } from './IndexStore';
import { InheritanceResolver } from './InheritanceResolver';
import { notRunByOnly } from './notRunByOnly';
import { TestSuiteMatcher } from './TestSuiteMatcher';

export class TestIndex {
    private store = new IndexStore();
    private parseQueue: Promise<void> = Promise.resolve();

    private classes = new ClassRegistry();
    private inheritance = new InheritanceResolver(this.classes);
    private ownTests = new Map<string, { testsuite: string; tests: TestDefinition[] }>();
    private testSuiteMatcher: TestSuiteMatcher;
    private ancestors: AncestorLoader;

    constructor(
        protected phpUnitXML: PHPUnitXML,
        private testParser: TestParser,
        private autoload = new ComposerAutoload(() => phpUnitXML.root()),
    ) {
        this.testSuiteMatcher = new TestSuiteMatcher(phpUnitXML);
        this.ancestors = new AncestorLoader(this.classes, testParser, autoload);
    }

    get size() {
        return this.store.size;
    }

    async update(uri: URI) {
        return this.enqueue(() => this.indexFile(uri));
    }

    async remove(uri: URI): Promise<IndexChange> {
        return this.enqueue(async () => {
            const deleted = this.removeFiles(uri);
            const change = await this.unindexClassesOf(uri);

            return { parsed: change.parsed, deleted: [...deleted, ...change.deleted] };
        });
    }

    has(uri: URI) {
        return !!this.store.find(uri);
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

    async add(uri: URI): Promise<IndexChange> {
        return this.enqueue(async () =>
            this.has(uri) ? { parsed: [], deleted: [] } : this.indexFile(uri),
        );
    }

    clear(): void {
        this.store.clear();
        this.ownTests.clear();
        this.testSuiteMatcher.reset();
        this.classes.clear();
        this.autoload.clear();
    }

    find(uri: URI): IndexedFile<TestDefinition> | undefined {
        return this.store.find(uri);
    }

    notRunByOnly(queued: TestDefinition[]): TestDefinition[] {
        return notRunByOnly(queued, (file) => this.find(URI.file(file))?.tests ?? []);
    }

    *files() {
        yield* this.store.files();
    }

    private enqueue(task: () => Promise<IndexChange>): Promise<IndexChange> {
        return new Promise<IndexChange>((resolve, reject) => {
            this.parseQueue = this.parseQueue
                .catch(() => {})
                .then(() => task().then(resolve, reject));
        });
    }

    private removeFiles(uri: URI): IndexedFile<TestDefinition>[] {
        const file = this.store.find(uri);
        if (file) {
            this.removeFile(file);
            return [file];
        }

        const folderPrefix = `${uri.toString().replace(/\/$/, '')}/`;
        const files = [...this.files()].filter((tracked) =>
            tracked.uri.toString().startsWith(folderPrefix),
        );
        for (const tracked of files) {
            this.removeFile(tracked);
        }

        return files;
    }

    private async unindexClassesOf(uri: URI): Promise<IndexChange> {
        const previous = this.classes.unregisterPath(uri.fsPath);

        return this.reparseDependents(uri, previous);
    }

    private async indexFile(uri: URI): Promise<IndexChange> {
        const testsuite = this.testSuiteMatcher.testsuiteOf(uri);
        if (!testsuite) {
            return this.isSupportFile(uri)
                ? this.indexSupportFile(uri)
                : { parsed: [], deleted: [] };
        }

        const previous = this.classes.unregisterPath(uri.fsPath);

        this.store.defineTestsuites(this.phpUnitXML.testSuites().map((s) => s.name));
        const own = this.storeTests(testsuite, uri, await this.parseTests(uri, testsuite));
        const dependents = await this.reparseDependents(uri, previous);

        return {
            parsed: [...own.parsed, ...dependents.parsed],
            deleted: [...own.deleted, ...dependents.deleted],
        };
    }

    private storeTests(testsuite: string, uri: URI, tests: TestDefinition[]): IndexChange {
        if (tests.length > 0) {
            this.store.set(testsuite, uri, tests);
            return { parsed: [{ uri, tests }], deleted: [] };
        }

        const file = this.store.find(uri);
        this.store.remove(uri);
        return { parsed: [], deleted: file ? [file] : [] };
    }

    private isSupportFile(uri: URI): boolean {
        return (
            this.testSuiteMatcher.isInTestsuiteDirectory(uri) ||
            this.classes.declaredIn(uri.fsPath).length > 0
        );
    }

    private async indexSupportFile(uri: URI): Promise<IndexChange> {
        const previous = this.classes.unregisterPath(uri.fsPath);
        const parseResult = await this.testParser.parseFile(uri.fsPath);
        if (parseResult) {
            await this.ancestors.register(parseResult);
        }

        return this.reparseDependents(uri, previous);
    }

    private async reparseDependents(uri: URI, previous: ClassInfo[] = []): Promise<IndexChange> {
        const files = new Set(
            this.getDependentClasses(uri.fsPath, previous).map((child) => child.uri),
        );
        const result: IndexChange = { parsed: [], deleted: [] };
        for (const file of files) {
            const { parsed, deleted } = await this.reparseFile(URI.file(file));
            result.parsed.push(...parsed);
            result.deleted.push(...deleted);
        }

        return result;
    }

    private getDependentClasses(fsPath: string, previous: ClassInfo[]) {
        return this.classes
            .dependentsOf([...previous, ...this.classes.declaredIn(fsPath)])
            .filter((dependent) => dependent.uri !== fsPath);
    }

    private async reparseFile(uri: URI): Promise<IndexChange> {
        const own = this.ownTests.get(uri.toString());
        const testsuite = own?.testsuite ?? this.testSuiteMatcher.testsuiteOf(uri);
        if (!testsuite) {
            return { parsed: [], deleted: [] };
        }

        const tests = own
            ? this.inheritance.resolve(own.tests)
            : await this.parseTests(uri, testsuite);

        return this.storeTests(testsuite, uri, tests);
    }

    private removeFile(file: IndexedFile<TestDefinition>): void {
        this.store.remove(file.uri);
        this.ownTests.delete(file.uri.toString());
    }

    private async parseTests(uri: URI, testsuite: string) {
        const parseResult = await this.testParser.parseFile(uri.fsPath, testsuite);
        if (!parseResult) {
            this.ownTests.delete(uri.toString());
            return [];
        }

        this.ownTests.set(uri.toString(), { testsuite, tests: parseResult.tests });
        await this.ancestors.register(parseResult);

        return this.inheritance.resolve(parseResult.tests);
    }
}
