import type { ComposerAutoload } from '../Composer/ComposerAutoload';
import { datasetNaming } from '../Dataset/DatasetNaming';
import type { ClassDescriptor } from '../Interpreter/types';
import type { TestParser } from '../TestParser/TestParser';
import type { DataProvider, TestDefinition } from '../types';
import { isInsideDirectory } from '../utils';
import type { ClassRegistry } from './ClassRegistry';

export interface TestFile {
    path: string;
    tests: TestDefinition[];
    includes: string[];
}

const usesProviders = ({ dataProviders, children = [] }: TestDefinition): boolean =>
    dataProviders !== undefined || children.some(usesProviders);

export class ExternalProviders {
    private readonly classesIn = new Map<string, Promise<ClassDescriptor[]>>();
    private readonly usersByFile = new Map<string, Set<string>>();

    constructor(
        private readonly classes: ClassRegistry,
        private readonly testParser: TestParser,
        private readonly autoload: ComposerAutoload,
    ) {}

    async addDataSets(file: TestFile): Promise<TestDefinition[]> {
        this.releaseUser(file.path);

        const tests: TestDefinition[] = [];
        for (const test of file.tests) {
            tests.push(usesProviders(test) ? await this.addTo(test, file) : test);
        }

        return tests;
    }

    usersOf(path: string): string[] {
        return this.within(path, this.usersByFile).flatMap((file) => [
            ...(this.usersByFile.get(file) ?? []),
        ]);
    }

    releaseUser(testFile: string): void {
        for (const [file, users] of this.usersByFile) {
            users.delete(testFile);
            if (users.size === 0) {
                this.usersByFile.delete(file);
                this.classesIn.delete(file);
            }
        }
    }

    forget(path: string): void {
        for (const file of this.within(path, this.classesIn)) {
            this.classesIn.delete(file);
        }
    }

    clear(): void {
        this.classesIn.clear();
        this.usersByFile.clear();
    }

    private within(path: string, files: Map<string, unknown>): string[] {
        return [...files.keys()].filter((file) => isInsideDirectory(path, file));
    }

    private async addTo(test: TestDefinition, file: TestFile): Promise<TestDefinition> {
        if (!test.dataProviders) {
            const children: TestDefinition[] = [];
            for (const child of test.children ?? []) {
                children.push(await this.addTo(child, file));
            }

            return { ...test, children };
        }

        const dataset = await this.labelsOf(test.dataProviders, file);
        const { dataset: _, ...annotations } = test.annotations ?? {};

        return {
            ...test,
            annotations: dataset.length > 0 ? { ...annotations, dataset } : annotations,
        };
    }

    private async labelsOf(providers: DataProvider[], file: TestFile): Promise<string[]> {
        const labels: string[] = [];
        let nextNumber: number | undefined = 0;

        for (const provider of providers) {
            const rows =
                'dataSets' in provider ? provider.dataSets : await this.readRows(provider, file);
            if (!rows) {
                nextNumber = undefined;
                continue;
            }
            for (const label of rows) {
                if (!datasetNaming.isNumbered(label)) {
                    labels.push(label);
                } else if (nextNumber !== undefined) {
                    labels.push(datasetNaming.indexed(nextNumber++));
                }
            }
        }

        return labels;
    }

    private async readRows(
        { classFQN, methodName }: { classFQN: string; methodName: string },
        file: TestFile,
        visited = new Set<string>(),
    ): Promise<string[] | undefined> {
        if (visited.has(classFQN)) {
            return undefined;
        }
        visited.add(classFQN);

        const cls = await this.findClass(classFQN, file);
        const method = cls?.methods.find(({ name }) => name === methodName);
        if (method) {
            const labels = method.dataSets();
            return labels.length > 0 ? labels : undefined;
        }

        for (const { traitFQN } of cls?.traitUses ?? []) {
            const rows = await this.readRows({ classFQN: traitFQN, methodName }, file, visited);
            if (rows) {
                return rows;
            }
        }

        return cls?.parentFQN
            ? this.readRows({ classFQN: cls.parentFQN, methodName }, file, visited)
            : undefined;
    }

    private async findClass(fqn: string, file: TestFile): Promise<ClassDescriptor | undefined> {
        const known = this.classes.get(fqn)?.uri;
        const candidates = [
            ...(known ? [known] : []),
            ...(await this.autoload.locate(fqn)),
            ...file.includes,
        ];

        for (const candidate of new Set(candidates)) {
            const users = this.usersByFile.get(candidate) ?? new Set<string>();
            this.usersByFile.set(candidate, users.add(file.path));

            const found = (await this.readClasses(candidate)).find((cls) => cls.fqn === fqn);
            if (found) {
                return found;
            }
        }

        return undefined;
    }

    private readClasses(file: string): Promise<ClassDescriptor[]> {
        const classes =
            this.classesIn.get(file) ?? this.testParser.readClasses(file).catch(() => []);
        this.classesIn.set(file, classes);

        return classes;
    }
}
