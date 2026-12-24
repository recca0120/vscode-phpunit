import { URI } from 'vscode-uri';
import type { TestDefinition } from '../types';
import type { IndexedFile } from './IndexedFile';

export class IndexStore {
    private suites = new Map<string, Map<string, TestDefinition[]>>();
    private fileIndex = new Map<string, string>();
    private definitionIndex = new Map<string, Set<TestDefinition>>();

    get size() {
        return this.suites.size;
    }

    defineTestsuites(names: string[]): void {
        for (const name of names) {
            if (!this.suites.has(name)) {
                this.suites.set(name, new Map<string, TestDefinition[]>());
            }
        }
    }

    set(testsuite: string, uri: URI, tests: TestDefinition[]): void {
        const uriStr = uri.toString();
        this.remove(uri);

        let suiteFiles = this.suites.get(testsuite);
        if (!suiteFiles) {
            suiteFiles = new Map<string, TestDefinition[]>();
            this.suites.set(testsuite, suiteFiles);
        }

        this.addToIndex(tests);
        suiteFiles.set(uriStr, tests);
        this.fileIndex.set(uriStr, testsuite);
    }

    remove(uri: URI): void {
        const uriStr = uri.toString();
        const testsuite = this.fileIndex.get(uriStr);
        if (!testsuite) {
            return;
        }
        const oldTests = this.suites.get(testsuite)?.get(uriStr);
        if (oldTests) {
            this.removeFromIndex(oldTests);
        }
        this.fileIndex.delete(uriStr);
        this.suites.get(testsuite)?.delete(uriStr);
    }

    find(uri: URI): IndexedFile<TestDefinition> | undefined {
        const uriStr = uri.toString();
        const testsuite = this.fileIndex.get(uriStr);
        if (!testsuite) {
            return undefined;
        }

        const tests = this.suites.get(testsuite)?.get(uriStr);
        if (!tests) {
            return undefined;
        }

        return { testsuite, uri, tests };
    }

    getDefinition(id: string): TestDefinition | undefined {
        return [...(this.definitionIndex.get(id) ?? [])].pop();
    }

    hasDefinition(id: string): boolean {
        return this.definitionIndex.has(id);
    }

    addDefinition(id: string, def: TestDefinition): void {
        if (!def.file) {
            return;
        }

        const uri = URI.file(def.file);
        const file = this.find(uri);
        if (!file) {
            return;
        }

        file.tests.push(def);
        this.index(id, def);
    }

    *files() {
        for (const [testsuite, files] of this.suites) {
            for (const [uriStr, tests] of files) {
                yield { testsuite, uri: URI.parse(uriStr), tests };
            }
        }
    }

    clear(): void {
        this.suites.clear();
        this.fileIndex.clear();
        this.definitionIndex.clear();
    }

    private index(id: string, def: TestDefinition): void {
        const definitions = this.definitionIndex.get(id) ?? new Set<TestDefinition>();
        this.definitionIndex.set(id, definitions.add(def));
    }

    private addToIndex(tests: TestDefinition[]): void {
        for (const test of tests) {
            this.index(test.id, test);
            if (test.children) {
                this.addToIndex(test.children);
            }
        }
    }

    private removeFromIndex(tests: TestDefinition[]): void {
        for (const test of tests) {
            const definitions = this.definitionIndex.get(test.id);
            definitions?.delete(test);
            if (definitions?.size === 0) {
                this.definitionIndex.delete(test.id);
            }
            if (test.children) {
                this.removeFromIndex(test.children);
            }
        }
    }
}
