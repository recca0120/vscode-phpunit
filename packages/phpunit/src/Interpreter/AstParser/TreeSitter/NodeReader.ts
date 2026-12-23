import type { Node as SyntaxNode } from '@vscode/tree-sitter-wasm';
import type { AstNode } from '../AstNode';

export interface NodeReader {
    expression(node: SyntaxNode): AstNode;
    statement(node: SyntaxNode): AstNode | undefined;
    statementsIn(body: SyntaxNode | null): AstNode[];
    declaration(node: SyntaxNode): AstNode | undefined;
    declarationsIn(body: SyntaxNode | null): AstNode[];
}

export type Readers<T = AstNode> = Record<string, (node: SyntaxNode) => T>;
