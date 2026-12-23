import type { FileInfo, PestCallDescriptor } from '../Interpreter/types';
import { type Annotations, type TestDefinition, TestType } from '../types';
import { splitFQN } from '../utils';
import type { ParseResult } from './ParseResult';
import { generatePestClassFQN } from './PestClassFQNGenerator';
import { TestDefinitionBuilder } from './TestDefinitionBuilder';

export class PestTestExtractor {
    private readonly names: { classFQN: string; namespace: string; className: string };
    private readonly tests: TestDefinitionBuilder;

    constructor(root: string, file: string) {
        const classFQN = generatePestClassFQN(root, file);
        this.names = { classFQN, ...splitFQN(classFQN) };
        this.tests = new TestDefinitionBuilder(classFQN, file);
    }

    extract({ pestCalls, programRange }: FileInfo): ParseResult | undefined {
        if (pestCalls.length === 0) {
            return undefined;
        }

        const { namespace } = this.names;
        const fileTest = this.tests.build({
            type: TestType.class,
            ...this.names,
            children: pestCalls.map((call) => this.defineCall(call, [])),
            annotations: {},
            range: programRange,
        });
        const namespaceTest = this.tests.build({
            type: TestType.namespace,
            classFQN: namespace,
            namespace,
            children: [fileTest],
            annotations: {},
            range: programRange,
        });

        return { tests: [namespaceTest], classes: [] };
    }

    private defineCall(call: PestCallDescriptor, describes: string[]): TestDefinition {
        const isDescribe = call.fnName === 'describe';
        const { name, label } = this.readName(call);
        const path = [...describes, isDescribe ? `\`${name}\`` : name];

        return this.tests.build({
            type: isDescribe ? TestType.describe : TestType.method,
            ...this.names,
            methodName: path.join(' → '),
            label,
            children: isDescribe ? call.children.map((child) => this.defineCall(child, path)) : [],
            annotations: this.readAnnotations(call),
            range: call.range,
        });
    }

    private readName({ fnName, description, chainCalls }: PestCallDescriptor): {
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
            name: chainCalls
                .map((call) => (call === 'preset' ? `${call}  ` : ` ${call} `))
                .join('→'),
            label: chainCalls.join(' → '),
        };
    }

    private readAnnotations(call: PestCallDescriptor): Annotations {
        return this.keepFilledIn({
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

    private keepFilledIn(annotations: Annotations): Annotations {
        return Object.fromEntries(
            Object.entries(annotations).filter(([, value]) =>
                Array.isArray(value) ? value.length > 0 : value,
            ),
        );
    }
}
