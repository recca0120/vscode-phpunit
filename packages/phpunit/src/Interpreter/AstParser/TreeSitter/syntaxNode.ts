import type { Node as SyntaxNode } from '@vscode/tree-sitter-wasm';
import type { AstNode, AstNodeLoc } from '../AstNode';

const isNode = (node: SyntaxNode | null): node is SyntaxNode => node !== null;

export const childrenOf = (node: SyntaxNode): SyntaxNode[] => node.children.filter(isNode);

export const namedChildrenOf = (node: SyntaxNode): SyntaxNode[] =>
    node.namedChildren.filter(isNode);

export const findChild = (node: SyntaxNode, type: string): SyntaxNode | undefined =>
    childrenOf(node).find((child) => child.type === type);

export const textOf = (node: SyntaxNode | null | undefined): string => node?.text ?? '';

export const variableNameOf = (node: SyntaxNode | null | undefined): string =>
    textOf(node).replace(/^\$/, '');

export const locationOf = (node: SyntaxNode, startAt: SyntaxNode = node): AstNodeLoc => ({
    start: { line: startAt.startPosition.row + 1, character: startAt.startPosition.column },
    end: { line: node.endPosition.row + 1, character: node.endPosition.column },
});

export const zero = (): AstNode => ({ kind: 'number', value: 0 });

export const emptyString = (): AstNode => ({ kind: 'string', value: '' });

export const unsupported = (node: SyntaxNode): AstNode => ({
    kind: 'unsupported_expression',
    loc: locationOf(node),
});
