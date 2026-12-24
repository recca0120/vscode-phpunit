import type { AstNode, CallNode } from '../../../AstParser/AstNode';
import type { Context, Expression } from '../../Expression';

export class StringFunctionExpression implements Expression<string> {
    constructor(
        private readonly name: string,
        private readonly run: (text: string, option?: string) => string,
    ) {}

    supports(node: AstNode): boolean {
        return node.kind === 'function_call_expression' && (node as CallNode).name === this.name;
    }

    resolve(node: AstNode, context: Context): string | undefined {
        const values = (node as CallNode).arguments.map((argument) => context.resolve(argument));
        if (!values.every((value) => typeof value === 'string')) {
            return undefined;
        }
        const [text, option] = values;

        return text === undefined ? undefined : this.run(text, option);
    }
}
