import type { AstNode } from '../AstNode';
import { type PhpReader, type Readers, toLocation } from './PhpReader';
import type { RawNode } from './rawNode';

export const stringReaders: Readers = {
    string: (raw) => ({ kind: 'string', value: raw.value ?? '', loc: toLocation(raw.loc) }),
    encapsed: readStringWithVariables,
};

function readStringWithVariables(raw: RawNode, php: PhpReader): AstNode {
    const parts = (raw.value ?? []).map((part: RawNode) =>
        part.kind === 'encapsedpart' ? part.expression : part,
    );

    return { kind: 'encapsed_string', parts: php.nodesIn(parts), loc: toLocation(raw.loc) };
}
