import type { AstNode, CallNode } from '../AstNode';
import { NOWHERE, type PhpReader, type Readers, toLocation } from './PhpReader';
import { nameOf, type RawNode } from './rawNode';

type Callee = { name: string; chain?: CallNode };

export const callReaders: Readers = {
    call: readCall,
    namedargument: readNamedArgument,
};

function readCall(raw: RawNode, php: PhpReader): CallNode {
    return {
        kind: 'function_call_expression',
        ...readCallee(raw.what, php),
        arguments: (raw.arguments ?? []).map((argument: RawNode) => php.expression(argument)),
        loc: toLocation(php.source.withoutLastSemicolon(raw.loc)) ?? NOWHERE,
    };
}

function readCallee(raw: RawNode, php: PhpReader): Callee {
    if (raw?.kind === 'propertylookup') {
        return { name: nameOf(raw.offset), chain: raw.what && readAsCall(raw.what, php) };
    }
    if (raw?.kind === 'call') {
        return { name: '', chain: readCall(raw, php) };
    }

    return { name: nameOf(raw) };
}

function readAsCall(raw: RawNode, php: PhpReader): CallNode {
    if (raw.kind === 'call') {
        return readCall(raw, php);
    }

    return {
        kind: 'function_call_expression',
        name: nameOf(raw),
        arguments: [],
        loc: toLocation(raw.loc) ?? NOWHERE,
    };
}

function readNamedArgument(raw: RawNode, php: PhpReader): AstNode {
    return {
        kind: 'argument',
        name: nameOf(raw.name),
        value: php.expression(raw.value),
        loc: toLocation(raw.loc),
    };
}
