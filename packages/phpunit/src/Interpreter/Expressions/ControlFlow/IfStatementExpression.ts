import type { AstNode, IfStatementNode } from '../../AstParser/AstNode';
import type { Context, Expression } from '../Expression';

class IfStatementExpression implements Expression<unknown> {
    supports(node: AstNode): boolean {
        return node.kind === 'if_statement';
    }

    resolve(node: AstNode, context: Context): unknown {
        return context.resolve((node as IfStatementNode).condition);
    }
}

export const ifStatementExpression = new IfStatementExpression();
