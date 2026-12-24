import type { AstNode, CallNode } from '../../AstParser/AstNode';
import { closureBodyOf } from './arguments';
import { walkChain } from './PestChain';

export class BrowserTestDetector {
    detect(test: CallNode): boolean {
        const body = closureBodyOf(test.arguments[test.arguments.length - 1]);
        if (body?.kind !== 'compound_statement') {
            return this.visitsPage(body);
        }

        return body.children.some((statement) =>
            this.visitsPage(
                statement.kind === 'expression_statement' ? statement.expression : statement,
            ),
        );
    }

    private visitsPage(node: AstNode | undefined): boolean {
        if (node?.kind === 'assignment_expression') {
            return this.visitsPage(node.value);
        }
        if (node?.kind !== 'function_call_expression') {
            return false;
        }

        return [...walkChain(node)].some(({ name }) => name === 'visit');
    }
}
