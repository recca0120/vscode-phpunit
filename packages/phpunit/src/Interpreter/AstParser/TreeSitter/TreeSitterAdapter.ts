import type { Node as SyntaxNode } from '@vscode/tree-sitter-wasm';
import type { AstNode } from '../AstNode';
import type { PhpReader, Readers } from './PhpReader';
import { callReaders } from './readCalls';
import { declarationReaders, readProgram } from './readDeclarations';
import { expressionReaders } from './readExpressions';
import { statementReaders } from './readStatements';
import { stringReaders } from './readStrings';
import { namedChildrenOf, unsupported } from './syntaxNode';

const allExpressionReaders: Readers = { ...expressionReaders, ...stringReaders, ...callReaders };

const php: PhpReader = {
    expression: (node) => allExpressionReaders[node.type]?.(node, php) ?? unsupported(node),
    statement: (node) => statementReaders[node.type]?.(node, php),
    statementsIn: (body) => readEach(body, php.statement),
    declaration: (node) => declarationReaders[node.type]?.(node, php),
    declarationsIn: (body) => readEach(body, php.declaration),
};

function readEach(
    body: SyntaxNode | null,
    read: (node: SyntaxNode) => AstNode | undefined,
): AstNode[] {
    return body ? namedChildrenOf(body).flatMap((child) => read(child) ?? []) : [];
}

export function adapt(rootNode: SyntaxNode): AstNode {
    return readProgram(rootNode, php);
}
