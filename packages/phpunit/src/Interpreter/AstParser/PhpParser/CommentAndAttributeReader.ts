import type { AstNodeAttrGroup, AstNodeComment } from '../AstNode';
import type { NodeReader } from './NodeReader';
import { nameOf, type RawNode, toLocation } from './rawNode';

export class CommentAndAttributeReader {
    constructor(private readonly nodes: NodeReader) {}

    readComments(raw: RawNode): AstNodeComment[] {
        const groups: RawNode[] = raw.attrGroups ?? [];
        const comments: RawNode[] = [...groups, raw].flatMap(
            (owner) => owner.leadingComments ?? [],
        );

        return comments.map(({ value, loc }) => ({ kind: 'comment', value, loc: toLocation(loc) }));
    }

    readAttributes(raw: RawNode): AstNodeAttrGroup[] {
        const groups: RawNode[] = raw.attrGroups ?? [];

        return groups
            .map(({ attrs = [] }) => ({
                attrs: attrs.map((attribute: RawNode) => ({
                    name: nameOf(attribute.name),
                    args: this.nodes.readAll(attribute.args),
                })),
            }))
            .filter(({ attrs }) => attrs.length > 0);
    }
}
