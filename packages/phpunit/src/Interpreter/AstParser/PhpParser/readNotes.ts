import type { AstNodeAttrGroup, AstNodeComment } from '../AstNode';
import { type PhpReader, toLocation } from './PhpReader';
import { nameOf, type RawNode } from './rawNode';

export function readComments(raw: RawNode): AstNodeComment[] {
    const groups: RawNode[] = raw.attrGroups ?? [];
    const comments: RawNode[] = [...groups, raw].flatMap((owner) => owner.leadingComments ?? []);

    return comments.map(({ value, loc }) => ({ kind: 'comment', value, loc: toLocation(loc) }));
}

export function readAttributes(raw: RawNode, php: PhpReader): AstNodeAttrGroup[] {
    const groups: RawNode[] = raw.attrGroups ?? [];

    return groups
        .map(({ attrs = [] }) => ({
            attrs: attrs.map((attribute: RawNode) => ({
                name: nameOf(attribute.name),
                args: php.nodesIn(attribute.args),
            })),
        }))
        .filter(({ attrs }) => attrs.length > 0);
}
