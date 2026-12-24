import type { ClassDescriptor, FileInfo, MethodDescriptor } from '../Interpreter/types';
import { type TestDefinition, TestType } from '../types';
import { splitFQN } from '../utils';
import type { ClassInfo } from './ClassInfo';
import type { ParseResult } from './ParseResult';
import { TestDefinitionBuilder } from './TestDefinitionBuilder';

export class PhpUnitTestExtractor {
    constructor(private readonly file: string) {}

    extract({ classes }: FileInfo): ParseResult | undefined {
        if (classes.length === 0) {
            return undefined;
        }

        return {
            tests: this.groupByNamespace(classes.filter((cls) => !cls.isAbstract && !cls.isTrait)),
            classes: classes.map((cls) => this.describeClass(cls)),
        };
    }

    private groupByNamespace(classes: ClassDescriptor[]): TestDefinition[] {
        const tests: TestDefinition[] = [];
        const classesByNamespace = new Map<string, TestDefinition[]>();
        for (const cls of classes) {
            const { namespace } = splitFQN(cls.fqn);
            const test = this.defineClass(cls);
            const neighbours = classesByNamespace.get(namespace);
            if (neighbours) {
                neighbours.push(test);
                continue;
            }
            if (!namespace) {
                tests.push(test);
                continue;
            }

            const children = [test];
            classesByNamespace.set(namespace, children);
            tests.push(this.defineNamespace(namespace, children, cls));
        }

        return tests;
    }

    private defineNamespace(
        namespace: string,
        children: TestDefinition[],
        { namespaceRange }: ClassDescriptor,
    ): TestDefinition {
        return new TestDefinitionBuilder(namespace, this.file).build({
            type: TestType.namespace,
            classFQN: namespace,
            namespace,
            children,
            annotations: {},
            ...namespaceRange,
        });
    }

    private defineClass(cls: ClassDescriptor): TestDefinition {
        return new TestDefinitionBuilder(cls.fqn, this.file).build({
            type: TestType.class,
            classFQN: cls.fqn,
            namespace: splitFQN(cls.fqn).namespace,
            className: cls.name,
            children: cls.methods
                .filter((method) => method.isTestMethod && !method.isAbstract)
                .map((method) => this.defineMethodWithDatasets(cls, method)),
            annotations: cls.annotations,
            ...cls.range,
        });
    }

    private defineMethodWithDatasets(
        cls: ClassDescriptor,
        method: MethodDescriptor,
    ): TestDefinition {
        const test = {
            ...this.defineMethod(cls, method),
            ...(method.dataProviders && { dataProviders: method.dataProviders }),
        };
        if (method.dataProviderLabels.length === 0) {
            return test;
        }

        return {
            ...test,
            annotations: { ...test.annotations, dataset: method.dataProviderLabels },
        };
    }

    private defineMethod(cls: ClassDescriptor, method: MethodDescriptor): TestDefinition {
        return new TestDefinitionBuilder(cls.fqn, this.file).build({
            type: TestType.method,
            classFQN: cls.fqn,
            namespace: splitFQN(cls.fqn).namespace,
            className: cls.name,
            methodName: method.name,
            children: [],
            annotations: method.annotations,
            ...method.range,
        });
    }

    private describeClass(cls: ClassDescriptor): ClassInfo {
        return {
            uri: this.file,
            classFQN: cls.fqn,
            parentFQN: cls.parentFQN,
            traitFQNs: cls.traitUses.map(({ traitFQN }) => traitFQN),
            traitAdaptations: cls.traitUses.flatMap(({ adaptations }) => adaptations),
            kind: cls.isTrait ? 'trait' : 'class',
            isAbstract: cls.isAbstract,
            methods: cls.methods
                .filter((method) => method.isTestMethod)
                .map((method) => this.defineMethod(cls, method)),
        };
    }
}
