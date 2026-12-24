import type { AstNode, BlockNode } from '../../AstParser/AstNode';
import type { Context, Expression } from '../Expression';
import { createBodyContext, executeBodyStatements, yieldedRows } from './BodyExecutor';

export function resolveCompoundBody(body: AstNode[], context: Context): unknown {
    return evaluateReturnStmt(body, context) ?? evaluateYields(body, context);
}

class CompoundStatementExpression implements Expression<unknown> {
    supports(node: AstNode): boolean {
        return node.kind === 'compound_statement';
    }

    resolve(node: AstNode, context: Context): unknown {
        const body = (node as BlockNode).children;
        if (!body) {
            return undefined;
        }

        return resolveCompoundBody(body, context);
    }
}

function evaluateReturnStmt(body: AstNode[], context: Context): unknown {
    const returns = body.filter((s) => s.kind === 'return_statement');
    if (returns.length !== 1) {
        return undefined;
    }

    const result = context.resolve(returns[0]);
    return result instanceof Map || Array.isArray(result) ? result : undefined;
}

function evaluateYields(body: AstNode[], context: Context): Map<string, unknown> | undefined {
    const ctx = createBodyContext(context.fork({}), { isLoop: false });
    executeBodyStatements(body, ctx);
    const rows = yieldedRows(ctx);

    return rows?.size ? rows : undefined;
}

export const compoundStatementExpression = new CompoundStatementExpression();
