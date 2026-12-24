import type { AstNode, ForeachStatementNode } from '../../AstParser/AstNode';
import type { Context, Expression } from '../Expression';
import { createBodyContext, executeBodyStatements, yieldedRows } from './BodyExecutor';

class ForeachExpression implements Expression<Map<string, unknown>> {
    supports(node: AstNode): boolean {
        return node.kind === 'foreach_statement';
    }

    resolve(node: AstNode, context: Context): Map<string, unknown> | undefined {
        const loop = node as ForeachStatementNode;
        const resolved = context.resolve(loop.source);
        if (!(resolved instanceof Map)) {
            return undefined;
        }

        const ctx = createBodyContext(context, { isLoop: true });

        for (const [key, item] of resolved.entries()) {
            context.bindings[loop.valueVariable] = item;
            if (loop.keyVariable) {
                context.bindings[loop.keyVariable] = /^\d+$/.test(key) ? Number(key) : key;
            }
            const signal = executeBodyStatements(loop.body, ctx);
            if (signal === 'break') {
                break;
            }
        }

        return yieldedRows(ctx);
    }
}

export const foreachExpression = new ForeachExpression();
