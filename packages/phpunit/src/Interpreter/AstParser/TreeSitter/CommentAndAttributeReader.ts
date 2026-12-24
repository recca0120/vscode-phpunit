import type { Node as SyntaxNode } from '@vscode/tree-sitter-wasm';
import type { AstNodeAttrGroup, AstNodeAttribute, AstNodeComment } from '../AstNode';
import type { CallReader } from './CallReader';
import { childrenOf, findChild, locationOf, namedChildrenOf, textOf } from './syntaxNode';

export class CommentAndAttributeReader {
    constructor(private readonly calls: CallReader) {}

    readComments(node: SyntaxNode): AstNodeComment[] {
        const inside = childrenOf(node).filter((child) => child.type === 'comment');
        const comments = inside.length > 0 ? inside : this.commentsBefore(node);

        return comments.map((comment) => ({
            kind: 'comment',
            value: comment.text,
            loc: locationOf(comment),
        }));
    }

    readAttributes(node: SyntaxNode): AstNodeAttrGroup[] {
        return childrenOf(node)
            .filter((child) => child.type === 'attribute_list')
            .flatMap(childrenOf)
            .filter((child) => child.type === 'attribute_group')
            .map((group) => ({
                attrs: namedChildrenOf(group)
                    .filter((child) => child.type === 'attribute')
                    .map((attribute) => this.readAttribute(attribute)),
            }))
            .filter(({ attrs }) => attrs.length > 0);
    }

    private commentsBefore(node: SyntaxNode): SyntaxNode[] {
        const comments: SyntaxNode[] = [];
        let previous = node.previousSibling;
        while (previous?.type === 'comment') {
            comments.push(previous);
            previous = previous.previousSibling;
        }

        return comments.reverse();
    }

    private readAttribute(node: SyntaxNode): AstNodeAttribute {
        const list = node.childForFieldName('parameters') ?? findChild(node, 'arguments');

        return {
            name: textOf(node.childForFieldName('name') ?? node.namedChildren[0]),
            args: this.calls.readArguments(list),
        };
    }
}
