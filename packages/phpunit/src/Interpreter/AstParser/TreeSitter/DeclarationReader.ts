import type { Node as SyntaxNode } from '@vscode/tree-sitter-wasm';
import type { AstNode, NamespaceNode, UseItemNode } from '../AstNode';
import type { PhpReader, Readers } from './PhpReader';
import { findChild, locationOf, namedChildrenOf, textOf, unsupported } from './syntaxNode';

const INCLUDE_EXPRESSIONS = new Set([
    'include_expression',
    'include_once_expression',
    'require_expression',
    'require_once_expression',
]);

export class DeclarationReader {
    private readonly readers: Readers<AstNode | undefined> = {
        namespace_definition: (node) => this.readNamespace(node),
        namespace_use_declaration: (node) => this.readImports(node),
        use_declaration: (node) => this.readImports(node),
        expression_statement: (node) => this.readExpressionStatement(node),
    };

    constructor(private readonly php: PhpReader) {}

    read(node: SyntaxNode) {
        return this.readers[node.type]?.(node);
    }

    readProgram(root: SyntaxNode): AstNode {
        const children: AstNode[] = [];
        let current = children;
        for (const child of namedChildrenOf(root)) {
            if (child.type === 'namespace_definition') {
                const namespace = this.readNamespace(child);
                children.push(namespace);
                current = child.childForFieldName('body') ? children : namespace.children;
                continue;
            }
            const declaration = this.php.declaration(child);
            if (declaration) {
                current.push(declaration);
            }
        }

        return { kind: 'program', children, loc: locationOf(root) };
    }

    private readNamespace(node: SyntaxNode): NamespaceNode {
        return {
            kind: 'namespace_definition',
            name: textOf(node.childForFieldName('name')),
            children: this.php.declarationsIn(node.childForFieldName('body')),
            loc: locationOf(node),
        };
    }

    private readImports(node: SyntaxNode): AstNode {
        const prefix = findChild(node, 'namespace_name')?.text;
        const group = findChild(node, 'namespace_use_group') ?? node;

        return {
            kind: 'namespace_use_declaration',
            items: namedChildrenOf(group)
                .filter((child) => child.type === 'namespace_use_clause')
                .flatMap((clause) => this.readImport(clause, prefix)),
            loc: locationOf(node),
        };
    }

    private readImport(clause: SyntaxNode, prefix: string | undefined): UseItemNode[] {
        const name = clause.namedChildren[0]?.text;
        if (name === undefined) {
            return [];
        }

        return [
            {
                kind: 'namespace_use_clause',
                name: prefix ? `${prefix}\\${name}` : name,
                alias: clause.childForFieldName('alias')?.text,
                loc: locationOf(clause),
            },
        ];
    }

    private readExpressionStatement(node: SyntaxNode): AstNode | undefined {
        const expression = node.namedChildren[0];
        if (!expression) {
            return undefined;
        }

        return {
            kind: 'expression_statement',
            expression: INCLUDE_EXPRESSIONS.has(expression.type)
                ? this.readInclude(expression)
                : this.php.expression(expression),
            loc: locationOf(node),
        };
    }

    private readInclude(node: SyntaxNode): AstNode {
        const path = node.namedChildren[0];

        return {
            kind: 'include_expression',
            path: path ? this.php.expression(path) : unsupported(node),
            loc: locationOf(node),
        };
    }
}
