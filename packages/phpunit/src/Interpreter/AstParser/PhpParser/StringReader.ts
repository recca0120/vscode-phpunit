import type { AstNode } from '../AstNode';
import { type PhpReader, type Readers, toLocation } from './PhpReader';
import type { RawNode } from './rawNode';

export class StringReader {
    private readonly readers: Readers = {
        string: (raw) => ({ kind: 'string', value: raw.value ?? '', loc: toLocation(raw.loc) }),
        encapsed: (raw) => this.readStringWithVariables(raw),
    };

    constructor(private readonly php: PhpReader) {}

    read(raw: RawNode) {
        return this.readers[raw.kind]?.(raw);
    }

    private readStringWithVariables(raw: RawNode): AstNode {
        const parts = (raw.value ?? []).map((part: RawNode) =>
            part.kind === 'encapsedpart' ? part.expression : part,
        );

        return {
            kind: 'encapsed_string',
            parts: this.php.nodesIn(parts),
            loc: toLocation(raw.loc),
        };
    }
}
