import type { AstNode, CallNode } from '../../AstParser/AstNode';
import type { PestCallDescriptor } from '../../types';
import { closureBodyOf, unwrapArgument } from './arguments';
import { BrowserTestDetector } from './BrowserTestDetector';
import { DatasetLabelReader } from './DatasetLabelReader';
import { PestChain } from './PestChain';

export class PestCallReader {
    private readonly datasets = new DatasetLabelReader();
    private readonly browserTests = new BrowserTestDetector();

    constructor(private readonly resolveClassName: (name: string) => string) {}

    read(call: CallNode): PestCallDescriptor[] {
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
                description: this.readDescription(root),
                range: root.loc,
                datasets: this.datasets.read(chain.datasets()),
                children: root.name === 'describe' ? this.readChildren(root) : [],
                chainCalls: chain.names(),
                skipped: chain.isSkipped() || undefined,
                skipReason: chain.skipReason(),
                todo: chain.isTodo() || undefined,
                todoAssignee: chain.todoAssignee(),
                todoIssue: chain.todoIssue(),
                only: chain.isOnly() || undefined,
                group: groups.length > 0 ? groups : undefined,
                browserTest: isTest ? this.browserTests.detect(root) : undefined,
                conditionalSkip: chain.conditionalSkip(),
            },
        ];
    }

    private readDescription(root: CallNode): string | undefined {
        const description = unwrapArgument(root.arguments[0]);
        if (description?.kind === 'string') {
            return description.value;
        }
        if (description?.kind === 'class_constant_access' && description.name === 'class') {
            return this.resolveClassName(description.scope);
        }

        return undefined;
    }

    private readChildren(describe: CallNode): PestCallDescriptor[] {
        return this.callsIn(closureBodyOf(describe.arguments[1])).flatMap((call) =>
            this.read(call),
        );
    }

    private callsIn(body: AstNode | undefined): CallNode[] {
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
}
