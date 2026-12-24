import type { AstNode, ForStatementNode } from '../../AstParser/AstNode';
import type { Context, Expression } from '../Expression';
import { compare } from '../Operators/BinaryExpression';
import {
    buildConditionNode,
    createBodyContext,
    executeBodyStatements,
    MAX_ITERATIONS,
    yieldedRows,
} from './BodyExecutor';

class ForExpression implements Expression<Map<string, unknown>> {
    supports(node: AstNode): boolean {
        return node.kind === 'for_statement';
    }

    resolve(node: AstNode, context: Context): Map<string, unknown> | undefined {
        const loop = node as ForStatementNode;
        if (!loop.init || !loop.condition || !loop.update) {
            return undefined;
        }

        const varName = loop.init.variable;

        const startValue = context.resolve(loop.init.value);
        if (typeof startValue !== 'number') {
            return undefined;
        }
        context.bindings[varName] = startValue;

        const conditionNode = buildConditionNode(
            varName,
            loop.condition.operator,
            loop.condition.value,
        );

        const updateNode = {
            kind: 'update_expression',
            variable: varName,
            operator: loop.update.operator,
        } as AstNode;

        const ctx = createBodyContext(context, { isLoop: true });
        let iterCount = 0;

        while (compare(conditionNode, context)) {
            const signal = executeBodyStatements(loop.body, ctx);
            if (signal === 'break') {
                break;
            }
            const newVal = context.resolve(updateNode);
            if (newVal === undefined) break;
            context.bindings[varName] = newVal;
            if (++iterCount > MAX_ITERATIONS) break;
        }

        return yieldedRows(ctx);
    }
}

export const forExpression = new ForExpression();
