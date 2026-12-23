import type { ClassDescriptor, FileInfo, MethodDescriptor } from '../Interpreter/types';
import { TestIdentifierFactory } from '../TestIdentifier/TestIdentifierFactory';
import { type TestDefinition, TestType } from '../types';
import { splitFQN } from '../utils';
import type { ClassInfo } from './ClassInfo';
import { defineTest } from './defineTest';
import type { ParseResult } from './ParseResult';

export function extractPhpUnitTests({ classes }: FileInfo, file: string): ParseResult | undefined {
    if (classes.length === 0) {
        return undefined;
    }

    return {
        tests: groupByNamespace(
            classes.filter((cls) => !cls.isAbstract && !cls.isTrait),
            file,
        ),
        classes: classes.map((cls) => describeClass(cls, file)),
    };
}

function groupByNamespace(classes: ClassDescriptor[], file: string): TestDefinition[] {
    const tests: TestDefinition[] = [];
    const classesByNamespace = new Map<string, TestDefinition[]>();
    for (const cls of classes) {
        const { namespace } = splitFQN(cls.fqn);
        const test = defineClass(cls, file);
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
        tests.push(defineNamespace(namespace, children, cls, file));
    }

    return tests;
}

function defineNamespace(
    namespace: string,
    children: TestDefinition[],
    { namespaceRange }: ClassDescriptor,
    file: string,
): TestDefinition {
    return defineTest(TestIdentifierFactory.create(namespace), {
        type: TestType.namespace,
        classFQN: namespace,
        namespace,
        children,
        annotations: {},
        file,
        range: namespaceRange,
    });
}

function defineClass(cls: ClassDescriptor, file: string): TestDefinition {
    return defineTest(TestIdentifierFactory.create(cls.fqn), {
        type: TestType.class,
        classFQN: cls.fqn,
        namespace: splitFQN(cls.fqn).namespace,
        className: cls.name,
        children: cls.methods
            .filter((method) => method.isTestMethod && !method.isAbstract)
            .map((method) => defineMethodWithDatasets(cls, method, file)),
        annotations: cls.annotations,
        file,
        range: cls.range,
    });
}

function defineMethodWithDatasets(
    cls: ClassDescriptor,
    method: MethodDescriptor,
    file: string,
): TestDefinition {
    const test = defineMethod(cls, method, file);
    if (method.dataProviderLabels.length === 0) {
        return test;
    }

    return { ...test, annotations: { ...test.annotations, dataset: method.dataProviderLabels } };
}

function defineMethod(
    cls: ClassDescriptor,
    method: MethodDescriptor,
    file: string,
): TestDefinition {
    return defineTest(TestIdentifierFactory.create(cls.fqn), {
        type: TestType.method,
        classFQN: cls.fqn,
        namespace: splitFQN(cls.fqn).namespace,
        className: cls.name,
        methodName: method.name,
        children: [],
        annotations: method.annotations,
        file,
        range: method.range,
    });
}

function describeClass(cls: ClassDescriptor, file: string): ClassInfo {
    return {
        uri: file,
        classFQN: cls.fqn,
        parentFQN: cls.parentFQN,
        traitFQNs: cls.traitUses.map(({ traitFQN }) => traitFQN),
        traitAdaptations: cls.traitUses.flatMap(({ adaptations }) => adaptations),
        kind: cls.isTrait ? 'trait' : 'class',
        isAbstract: cls.isAbstract,
        methods: cls.methods
            .filter((method) => method.isTestMethod)
            .map((method) => defineMethod(cls, method, file)),
    };
}
