import type { Node as SyntaxNode } from '@vscode/tree-sitter-wasm';
import type { AstNode, NamespaceNode, UseItemNode } from '../AstNode';
import type { PhpReader, Readers } from './PhpReader';
import { callReaders } from './readCalls';
import { classReaders } from './readClasses';
import { findChild, locationOf, namedChildrenOf, textOf, unsupported } from './syntaxNode';

const INCLUDE_EXPRESSIONS = new Set([
    'include_expression',
    'include_once_expression',
    'require_expression',
    'require_once_expression',
]);

export const declarationReaders: Readers<AstNode | undefined> = {
    ...classReaders,
    namespace_definition: readNamespace,
    namespace_use_declaration: readImports,
    use_declaration: readImports,
    expression_statement: readExpressionStatement,
    function_call_expression: callReaders.function_call_expression,
};

export function readProgram(root: SyntaxNode, php: PhpReader): AstNode {
    const children: AstNode[] = [];
    let current = children;
    for (const child of namedChildrenOf(root)) {
        if (child.type === 'namespace_definition') {
            const namespace = readNamespace(child, php);
            children.push(namespace);
            current = child.childForFieldName('body') ? children : namespace.children;
            continue;
        }
        const declaration = php.declaration(child);
        if (declaration) {
            current.push(declaration);
        }
    }

    return { kind: 'program', children, loc: locationOf(root) };
}

function readNamespace(node: SyntaxNode, php: PhpReader): NamespaceNode {
    return {
        kind: 'namespace_definition',
        name: textOf(node.childForFieldName('name')),
        children: php.declarationsIn(node.childForFieldName('body')),
        loc: locationOf(node),
    };
}

function readImports(node: SyntaxNode): AstNode {
    const prefix = findChild(node, 'namespace_name')?.text;
    const group = findChild(node, 'namespace_use_group') ?? node;

    return {
        kind: 'namespace_use_declaration',
        items: namedChildrenOf(group)
            .filter((child) => child.type === 'namespace_use_clause')
            .flatMap((clause) => readImport(clause, prefix)),
        loc: locationOf(node),
    };
}

function readImport(clause: SyntaxNode, prefix: string | undefined): UseItemNode[] {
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

function readExpressionStatement(node: SyntaxNode, php: PhpReader): AstNode | undefined {
    const expression = node.namedChildren[0];
    if (!expression) {
        return undefined;
    }

    return {
        kind: 'expression_statement',
        expression: INCLUDE_EXPRESSIONS.has(expression.type)
            ? readInclude(expression, php)
            : php.expression(expression),
        loc: locationOf(node),
    };
}

function readInclude(node: SyntaxNode, php: PhpReader): AstNode {
    const path = node.namedChildren[0];

    return {
        kind: 'include_expression',
        path: path ? php.expression(path) : unsupported(node),
        loc: locationOf(node),
    };
}
