import type { AstNode, CallNode } from '../AstNode';
import { NOWHERE, type PhpReader, type Readers, toLocation } from './PhpReader';
import { nameOf, type RawNode } from './rawNode';

type Callee = { name: string; chain?: CallNode };

export class CallReader {
    private readonly readers: Readers = {
        call: (raw) => this.readCall(raw),
        namedargument: (raw) => this.readNamedArgument(raw),
    };

    constructor(private readonly php: PhpReader) {}

    read(raw: RawNode) {
        return this.readers[raw.kind]?.(raw);
    }

    private readCall(raw: RawNode): CallNode {
        return {
            kind: 'function_call_expression',
            ...this.readCallee(raw.what),
            arguments: (raw.arguments ?? []).map((argument: RawNode) =>
                this.php.expression(argument),
            ),
            loc: toLocation(this.php.source.withoutLastSemicolon(raw.loc)) ?? NOWHERE,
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
            value: this.php.expression(raw.value),
            loc: toLocation(raw.loc),
        };
    }
}
