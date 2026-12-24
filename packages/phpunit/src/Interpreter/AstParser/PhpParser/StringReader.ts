import type { AstNode } from '../AstNode';
import type { NodeReader, Readers } from './NodeReader';
import type { RawNode } from './rawNode';
import { toLocation } from './rawNode';

export class StringReader {
    readonly readers: Readers = {
        string: (raw) => ({ kind: 'string', value: raw.value ?? '', loc: toLocation(raw.loc) }),
        encapsed: (raw) => this.readStringWithVariables(raw),
    };

    constructor(private readonly nodes: NodeReader) {}

    private readStringWithVariables(raw: RawNode): AstNode {
        const parts = (raw.value ?? []).map((part: RawNode) =>
            part.kind === 'encapsedpart' ? part.expression : part,
        );

        return {
            kind: 'encapsed_string',
            parts: parts.map((part: RawNode) => this.nodes.expression(part)),
            loc: toLocation(raw.loc),
        };
    }
}
