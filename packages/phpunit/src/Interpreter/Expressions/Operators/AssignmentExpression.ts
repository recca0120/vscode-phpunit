import type { AssignmentNode, AstNode } from '../../AstParser/AstNode';
import type { Context, Expression } from '../Expression';

const compoundOperators: Record<string, (a: number, b: number) => number> = {
    '+=': (a, b) => a + b,
    '-=': (a, b) => a - b,
    '*=': (a, b) => a * b,
    '%=': (a, b) => a % b,
};

const isText = (value: unknown): value is string | number =>
    typeof value === 'string' || typeof value === 'number';

class AssignmentExpression implements Expression<unknown> {
    supports(node: AstNode): boolean {
        return node.kind === 'assignment_expression';
    }

    resolve(node: AstNode, context: Context): unknown {
        const assign = node as AssignmentNode;
        const result = this.evaluate(assign, context);
        if (result === undefined) {
            delete context.bindings[assign.variable];
            return undefined;
        }
        context.bindings[assign.variable] = result;

        return result;
    }

    private evaluate(assign: AssignmentNode, context: Context): unknown {
        if (!assign.operator) {
            return context.resolve(assign.value);
        }

        if (assign.operator === '.=') {
            return this.append(context.bindings[assign.variable], context.resolve(assign.value));
        }

        const fn = compoundOperators[assign.operator];
        if (!fn) {
            return undefined;
        }

        const step = context.resolve(assign.value);
        if (typeof step !== 'number') {
            return undefined;
        }

        const current = context.bindings[assign.variable];
        if (typeof current !== 'number') {
            return 0;
        }

        return fn(current, step);
    }

    private append(current: unknown, addition: unknown): string | undefined {
        return isText(current) && isText(addition) ? `${current}${addition}` : undefined;
    }
}

export const assignmentExpression = new AssignmentExpression();
