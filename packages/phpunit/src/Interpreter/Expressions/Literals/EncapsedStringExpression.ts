import type { AstNode, EncapsedStringNode } from '../../AstParser/AstNode';
import type { Context, Expression } from '../Expression';

const COMPLEX_PARTS = new Set([
    'subscript_access_expression',
    'function_call_expression',
    'unsupported_expression',
]);

class EncapsedStringExpression implements Expression<string> {
    supports(node: AstNode): boolean {
        return node.kind === 'encapsed_string';
    }

    resolve(node: AstNode, context: Context): string | undefined {
        const texts = (node as EncapsedStringNode).parts.map((part) => this.textOf(part, context));

        return texts.includes(undefined) ? undefined : texts.join('');
    }

    private textOf(part: AstNode, context: Context): string | undefined {
        if (part.kind === 'string') {
            return part.value;
        }
        if (part.kind === 'variable') {
            return String(context.resolve(part) ?? `$${part.name}`);
        }
        if (!COMPLEX_PARTS.has(part.kind)) {
            return '';
        }
        const value = context.resolve(part);

        return typeof value === 'string' || typeof value === 'number' ? String(value) : undefined;
    }
}

export const encapsedStringExpression = new EncapsedStringExpression();
