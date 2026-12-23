import type { Node as SyntaxNode } from '@vscode/tree-sitter-wasm';
import type { AstNode } from '../AstNode';

export interface PhpReader {
    expression(node: SyntaxNode): AstNode;
    statement(node: SyntaxNode): AstNode | undefined;
    statementsIn(body: SyntaxNode | null): AstNode[];
    declaration(node: SyntaxNode): AstNode | undefined;
    declarationsIn(body: SyntaxNode | null): AstNode[];
}

export type ReadNode<T = AstNode> = (node: SyntaxNode, php: PhpReader) => T;

export type Readers<T = AstNode> = Record<string, ReadNode<T>>;
