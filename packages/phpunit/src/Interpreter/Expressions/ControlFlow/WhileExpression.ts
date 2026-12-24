import type { AstNode, WhileStatementNode } from '../../AstParser/AstNode';
import type { Context, Expression } from '../Expression';
import { compare } from '../Operators/BinaryExpression';
import {
    buildConditionNode,
    createBodyContext,
    executeBodyStatements,
    MAX_ITERATIONS,
    yieldedRows,
} from './BodyExecutor';

class WhileExpression implements Expression<Map<string, unknown>> {
    supports(node: AstNode): boolean {
        return node.kind === 'while_statement';
    }

    resolve(node: AstNode, context: Context): Map<string, unknown> | undefined {
        const loop = node as WhileStatementNode;
        const { variable, operator, value: limitNode } = loop.condition;
        const limitRaw = context.resolve(limitNode);
        if (typeof limitRaw !== 'number' || !variable) {
            return undefined;
        }

        const ctx = createBodyContext(context, { isLoop: true });
        let iterCount = 0;

        const conditionNode = buildConditionNode(variable, operator, limitNode);
        while (compare(conditionNode, context)) {
            const signal = executeBodyStatements(loop.body, ctx);
            if (signal === 'break') {
                break;
            }
            if (++iterCount > MAX_ITERATIONS) break;
        }

        return yieldedRows(ctx);
    }
}

export const whileExpression = new WhileExpression();
