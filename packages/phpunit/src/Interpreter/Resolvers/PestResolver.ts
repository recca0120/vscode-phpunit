import type { AstNode, CallNode } from '../AstParser/AstNode';
import type { Interpreter } from '../Interpreter';
import type { FileInfo, PestCallDescriptor, Resolver } from '../types';
import { CallVisitor } from '../Visitors/CallVisitor';
import { FQNResolver } from './FQNResolver';
import { closureBodyOf, unwrapArgument } from './Pest/arguments';
import { isBrowserTest } from './Pest/browserTest';
import { readDatasetLabels } from './Pest/datasetLabels';
import { PestChain } from './Pest/PestChain';

export class PestResolver implements Resolver {
    private pestCalls: PestCallDescriptor[] = [];

    reset(): void {
        this.pestCalls = [];
    }

    resolve(interpreter: Interpreter): void {
        const names = interpreter.getResolver(FQNResolver);
        const visitor = interpreter.getVisitor(CallVisitor);
        this.pestCalls = visitor.calls.flatMap((call) =>
            describeCall(call, (name) => names.resolveFQN(name, visitor.scopeOf(call))),
        );
    }

    contribute(result: Partial<FileInfo>): void {
        result.pestCalls = this.pestCalls;
    }
}

type ResolveClassName = (name: string) => string;

function describeCall(call: CallNode, resolveClassName: ResolveClassName): PestCallDescriptor[] {
    const chain = PestChain.from(call);
    if (!chain) {
        return [];
    }

    const { root } = chain;
    const isTest = root.name === 'it' || root.name === 'test';
    const groups = chain.groups();

    return [
        {
            fnName: root.name,
            description: readDescription(root, resolveClassName),
            range: root.loc,
            datasets: readDatasetLabels(chain.datasets()),
            children: root.name === 'describe' ? readChildren(root, resolveClassName) : [],
            chainCalls: chain.names(),
            skipped: chain.isSkipped() || undefined,
            skipReason: chain.skipReason(),
            todo: chain.isTodo() || undefined,
            todoAssignee: chain.todoAssignee(),
            todoIssue: chain.todoIssue(),
            only: chain.isOnly() || undefined,
            group: groups.length > 0 ? groups : undefined,
            browserTest: isTest ? isBrowserTest(root) : undefined,
            conditionalSkip: chain.conditionalSkip(),
        },
    ];
}

function readDescription(root: CallNode, resolveClassName: ResolveClassName): string | undefined {
    const description = unwrapArgument(root.arguments[0]);
    if (description?.kind === 'string') {
        return description.value;
    }
    if (description?.kind === 'class_constant_access' && description.name === 'class') {
        return resolveClassName(description.scope);
    }

    return undefined;
}

function readChildren(
    describe: CallNode,
    resolveClassName: ResolveClassName,
): PestCallDescriptor[] {
    return callsIn(closureBodyOf(describe.arguments[1])).flatMap((call) =>
        describeCall(call, resolveClassName),
    );
}

function callsIn(body: AstNode | undefined): CallNode[] {
    if (body?.kind === 'function_call_expression') {
        return [body];
    }
    if (body?.kind !== 'compound_statement') {
        return [];
    }

    return body.children.flatMap((statement) =>
        statement.kind === 'expression_statement' &&
        statement.expression.kind === 'function_call_expression'
            ? [statement.expression]
            : [],
    );
}
