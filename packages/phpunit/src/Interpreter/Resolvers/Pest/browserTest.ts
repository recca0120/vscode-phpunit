import type { AstNode, CallNode } from '../../AstParser/AstNode';
import { closureBodyOf } from './arguments';
import { walkChain } from './PestChain';

export function isBrowserTest(test: CallNode): boolean {
    const body = closureBodyOf(test.arguments[test.arguments.length - 1]);
    if (body?.kind !== 'compound_statement') {
        return visitsPage(body);
    }

    return body.children.some((statement) =>
        visitsPage(statement.kind === 'expression_statement' ? statement.expression : statement),
    );
}

function visitsPage(node: AstNode | undefined): boolean {
    if (node?.kind === 'assignment_expression') {
        return visitsPage(node.value);
    }
    if (node?.kind !== 'function_call_expression') {
        return false;
    }

    return [...walkChain(node)].some(({ name }) => name === 'visit');
}
