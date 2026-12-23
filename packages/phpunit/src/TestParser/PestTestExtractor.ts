import type { FileInfo, PestCallDescriptor } from '../Interpreter/types';
import type { TestIdentifier } from '../TestIdentifier/TestIdentifier';
import { TestIdentifierFactory } from '../TestIdentifier/TestIdentifierFactory';
import { type Annotations, type TestDefinition, TestType } from '../types';
import { splitFQN } from '../utils';
import { defineTest } from './defineTest';
import type { ParseResult } from './ParseResult';
import { generatePestClassFQN } from './PestClassFQNGenerator';

type PestFile = {
    file: string;
    classFQN: string;
    namespace: string;
    className: string;
    identifier: TestIdentifier;
};

export function extractPestTests(
    { pestCalls, programRange }: FileInfo,
    file: string,
    root: string,
): ParseResult | undefined {
    if (pestCalls.length === 0) {
        return undefined;
    }

    const classFQN = generatePestClassFQN(root, file);
    const { namespace, className } = splitFQN(classFQN);
    const identifier = TestIdentifierFactory.create(classFQN);
    const pestFile: PestFile = { file, classFQN, namespace, className, identifier };
    const fileTest = defineTest(identifier, {
        type: TestType.class,
        classFQN,
        namespace,
        className,
        children: pestCalls.map((call) => defineCall(call, pestFile, [])),
        annotations: {},
        file,
        range: programRange,
    });
    const namespaceTest = defineTest(identifier, {
        type: TestType.namespace,
        classFQN: namespace,
        namespace,
        children: [fileTest],
        annotations: {},
        file,
        range: programRange,
    });

    return { tests: [namespaceTest], classes: [] };
}

function defineCall(
    call: PestCallDescriptor,
    pestFile: PestFile,
    describes: string[],
): TestDefinition {
    const { identifier, ...location } = pestFile;
    const isDescribe = call.fnName === 'describe';
    const { name, label } = readName(call);
    const path = [...describes, isDescribe ? `\`${name}\`` : name];

    return defineTest(identifier, {
        type: isDescribe ? TestType.describe : TestType.method,
        ...location,
        methodName: path.join(' → '),
        label,
        children: isDescribe ? call.children.map((child) => defineCall(child, pestFile, path)) : [],
        annotations: readAnnotations(call),
        range: call.range,
    });
}

function readName({ fnName, description, chainCalls }: PestCallDescriptor): {
    name: string;
    label: string;
} {
    if (description !== undefined) {
        const name = fnName === 'it' ? `it ${description}` : description;

        return { name, label: name };
    }
    if (fnName !== 'arch') {
        return { name: fnName, label: fnName };
    }

    return {
        name: chainCalls.map((call) => (call === 'preset' ? `${call}  ` : ` ${call} `)).join('→'),
        label: chainCalls.join(' → '),
    };
}

function readAnnotations(call: PestCallDescriptor): Annotations {
    return keepFilledIn({
        dataset: call.datasets,
        skipped: call.skipped,
        skipReason: call.skipReason,
        todo: call.todo,
        todoAssignee: call.todoAssignee,
        todoIssue: call.todoIssue,
        only: call.only,
        group: call.group,
        browserTest: call.browserTest,
        conditionalSkip: call.conditionalSkip,
    });
}

function keepFilledIn(annotations: Annotations): Annotations {
    return Object.fromEntries(
        Object.entries(annotations).filter(([, value]) =>
            Array.isArray(value) ? value.length > 0 : value,
        ),
    );
}
