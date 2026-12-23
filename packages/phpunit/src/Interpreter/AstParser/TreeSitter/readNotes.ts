import type { Node as SyntaxNode } from '@vscode/tree-sitter-wasm';
import type { AstNodeAttrGroup, AstNodeAttribute, AstNodeComment } from '../AstNode';
import type { PhpReader } from './PhpReader';
import { readArguments } from './readCalls';
import { childrenOf, findChild, locationOf, namedChildrenOf, textOf } from './syntaxNode';

export function readComments(node: SyntaxNode): AstNodeComment[] {
    const inside = childrenOf(node).filter((child) => child.type === 'comment');
    const comments = inside.length > 0 ? inside : commentsBefore(node);

    return comments.map((comment) => ({
        kind: 'comment',
        value: comment.text,
        loc: locationOf(comment),
    }));
}

function commentsBefore(node: SyntaxNode): SyntaxNode[] {
    const comments: SyntaxNode[] = [];
    let previous = node.previousSibling;
    while (previous?.type === 'comment') {
        comments.push(previous);
        previous = previous.previousSibling;
    }

    return comments.reverse();
}

export function readAttributes(node: SyntaxNode, php: PhpReader): AstNodeAttrGroup[] {
    return childrenOf(node)
        .filter((child) => child.type === 'attribute_list')
        .flatMap(childrenOf)
        .filter((child) => child.type === 'attribute_group')
        .map((group) => ({
            attrs: namedChildrenOf(group)
                .filter((child) => child.type === 'attribute')
                .map((attribute) => readAttribute(attribute, php)),
        }))
        .filter(({ attrs }) => attrs.length > 0);
}

function readAttribute(node: SyntaxNode, php: PhpReader): AstNodeAttribute {
    const list = node.childForFieldName('parameters') ?? findChild(node, 'arguments');

    return {
        name: textOf(node.childForFieldName('name') ?? node.namedChildren[0]),
        args: readArguments(list, php),
    };
}
