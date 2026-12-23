import { dirname, isAbsolute, join, normalize } from 'node:path';
import type { AstNode } from '../Interpreter/AstParser/AstNode';

type NodeOf<Kind extends AstNode['kind']> = Extract<AstNode, { kind: Kind }>;

export class IncludeResolver {
    constructor(private readonly file: string) {}

    resolve(ast: AstNode): string[] {
        return this.topLevelStatements(ast)
            .flatMap((statement) => this.includedPath(statement) ?? [])
            .map((path) => normalize(isAbsolute(path) ? path : join(dirname(this.file), path)));
    }

    private topLevelStatements(ast: AstNode): AstNode[] {
        if (ast.kind !== 'program') {
            return [];
        }

        return ast.children.flatMap((child) =>
            child.kind === 'namespace_definition' ? child.children : [child],
        );
    }

    private includedPath(statement: AstNode): string | undefined {
        if (
            statement.kind !== 'expression_statement' ||
            statement.expression.kind !== 'include_expression'
        ) {
            return undefined;
        }

        return this.read(statement.expression.path);
    }

    private read(node: AstNode): string | undefined {
        switch (node.kind) {
            case 'string':
                return node.value;
            case 'magic_constant':
                return this.readMagicConstant(node.name);
            case 'binary_expression':
                return this.readJoinedText(node);
            case 'function_call_expression':
                return this.readDirname(node);
            default:
                return undefined;
        }
    }

    private readMagicConstant(name: string): string | undefined {
        switch (name) {
            case '__DIR__':
                return dirname(this.file);
            case '__FILE__':
                return this.file;
            default:
                return undefined;
        }
    }

    private readJoinedText({
        operator,
        left,
        right,
    }: NodeOf<'binary_expression'>): string | undefined {
        const start = this.read(left);
        const end = this.read(right);
        if (operator !== '.' || start === undefined || end === undefined) {
            return undefined;
        }

        return start + end;
    }

    private readDirname(call: NodeOf<'function_call_expression'>): string | undefined {
        if (call.name !== 'dirname' || call.chain || call.arguments.length !== 1) {
            return undefined;
        }
        const path = this.read(call.arguments[0]);

        return path === undefined ? undefined : dirname(path);
    }
}
