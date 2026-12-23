import { datasetNaming } from '../Dataset/DatasetNaming';
import type { PHPUnitXML } from '../PHPUnitXML/PHPUnitXML';
import { TestIdentifierFactory } from '../TestIdentifier/TestIdentifierFactory';
import { type TestDefinition, TestType } from '../types';

export type TestNode = {
    definition: TestDefinition;
    groups: string[];
    children: TestNode[];
};

export const buildTestHierarchy = (tests: TestDefinition[], phpUnitXML?: PHPUnitXML): TestNode[] =>
    new TestHierarchy(phpUnitXML).build(tests);

const partsOf = (namespace: string | undefined): string[] =>
    (namespace ?? '').split('\\').filter(Boolean);

class TestHierarchy {
    private readonly roots: TestNode[] = [];
    private readonly hasManySuites: boolean;

    constructor(private readonly phpUnitXML?: PHPUnitXML) {
        this.hasManySuites = (phpUnitXML?.testSuiteNames() ?? []).length > 1;
    }

    build(tests: TestDefinition[]): TestNode[] {
        for (const test of tests) {
            this.add(test, this.roots);
        }

        return this.roots;
    }

    private add(test: TestDefinition, siblings: TestNode[]): void {
        switch (test.type) {
            case TestType.namespace:
                this.addNamespace(test, siblings);
                break;
            case TestType.class:
            case TestType.describe:
            case TestType.method:
                siblings.push(this.createTest(test, test.children ?? []));
                break;
        }
    }

    private addNamespace(test: TestDefinition, siblings: TestNode[]): void {
        const parent = this.hasManySuites ? this.openSuite(test, siblings) : siblings;
        const children = this.openNamespace(test, parent);
        for (const child of test.children ?? []) {
            this.add(child, children);
        }
    }

    private openSuite({ testsuite }: TestDefinition, siblings: TestNode[]): TestNode[] {
        if (!testsuite) {
            return siblings;
        }

        return this.openBranch(
            {
                type: TestType.testsuite,
                id: `testsuite:${testsuite}`,
                label: testsuite,
                testsuite,
            },
            siblings,
        );
    }

    private openNamespace(test: TestDefinition, siblings: TestNode[]): TestNode[] {
        const type = TestType.namespace;
        const identifier = TestIdentifierFactory.create(test.classFQN ?? '');
        const parts = partsOf(test.label);
        const hiddenParts = this.hasManySuites ? this.countPartsNamedBySuite(test) : 0;

        return parts.slice(hiddenParts).reduce((children, part, index) => {
            const classFQN = parts.slice(0, hiddenParts + index + 1).join('\\');

            return this.openBranch(
                {
                    type,
                    id: identifier.uniqueId({ type, classFQN }),
                    namespace: classFQN,
                    label: identifier.generateLabel({ type, classFQN: part }),
                },
                children,
            );
        }, siblings);
    }

    private openBranch(definition: TestDefinition, siblings: TestNode[]): TestNode[] {
        const existing = siblings.find((node) => node.definition.id === definition.id);
        if (existing) {
            return existing.children;
        }

        const node: TestNode = { definition, groups: [], children: [] };
        siblings.push(node);

        return node.children;
    }

    private countPartsNamedBySuite({ testsuite, label }: TestDefinition): number {
        if (!testsuite || !this.phpUnitXML) {
            return 0;
        }

        const parts = partsOf(label).map((part) => part.toLowerCase());
        const lengths = this.phpUnitXML
            .testSuiteDirectories(testsuite)
            .map((directory) => directory.toLowerCase().split(/[/\\]/).filter(Boolean))
            .filter((folders) => folders.every((folder, index) => folder === parts[index]))
            .map((folders) => folders.length);

        return Math.max(0, ...lengths);
    }

    private createTest(
        test: TestDefinition,
        children: TestDefinition[],
        parentGroups: string[] = [],
    ): TestNode {
        if (!test.file) {
            throw new Error(`Test definition ${test.id} has no file`);
        }
        const groups = [...new Set([...this.listOf(test, 'group'), ...parentGroups])];

        return {
            definition: test,
            groups,
            children: children.map((child) =>
                this.createTest(child, this.childrenWithDataSets(child), groups),
            ),
        };
    }

    private childrenWithDataSets(test: TestDefinition): TestDefinition[] {
        return [
            ...(test.children ?? []),
            ...datasetNaming.fromAnnotations(test, this.listOf(test, 'dataset')),
        ];
    }

    private listOf(test: TestDefinition, name: 'group' | 'dataset'): string[] {
        return (test.annotations?.[name] as string[] | undefined) ?? [];
    }
}
