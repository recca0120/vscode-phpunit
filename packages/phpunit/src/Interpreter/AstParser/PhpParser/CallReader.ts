import type { AstNode, CallNode } from '../AstNode';
import type { NodeReader, Readers } from './NodeReader';
import { NOWHERE, nameOf, type RawNode, toLocation } from './rawNode';

type Callee = { name: string; chain?: CallNode };

export class CallReader {
    readonly readers: Readers = {
        call: (raw) => this.readCall(raw),
        namedargument: (raw) => this.readNamedArgument(raw),
    };

    constructor(private readonly nodes: NodeReader) {}

    private readCall(raw: RawNode): CallNode {
        return {
            kind: 'function_call_expression',
            ...this.readCallee(raw.what),
            arguments: (raw.arguments ?? []).map((argument: RawNode) =>
                this.nodes.expression(argument),
            ),
            loc: toLocation(this.nodes.source.withoutLastSemicolon(raw.loc)) ?? NOWHERE,
        };
    }

    private readCallee(raw: RawNode): Callee {
        if (raw?.kind === 'propertylookup') {
            return { name: nameOf(raw.offset), chain: raw.what && this.readAsCall(raw.what) };
        }
        if (raw?.kind === 'call') {
            return { name: '', chain: this.readCall(raw) };
        }

        return { name: nameOf(raw) };
    }

    private readAsCall(raw: RawNode): CallNode {
        if (raw.kind === 'call') {
            return this.readCall(raw);
        }

        return {
            kind: 'function_call_expression',
            name: nameOf(raw),
            arguments: [],
            loc: toLocation(raw.loc) ?? NOWHERE,
        };
    }

    private readNamedArgument(raw: RawNode): AstNode {
        return {
            kind: 'argument',
            name: nameOf(raw.name),
            value: this.nodes.expression(raw.value),
            loc: toLocation(raw.loc),
        };
    }
}
