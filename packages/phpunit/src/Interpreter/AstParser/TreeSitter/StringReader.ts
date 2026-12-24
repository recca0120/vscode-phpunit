import type { Node as SyntaxNode } from '@vscode/tree-sitter-wasm';
import type { AstNode } from '../AstNode';
import type { NodeReader, Readers } from './NodeReader';
import { locationOf, namedChildrenOf, variableNameOf } from './syntaxNode';

const ESCAPE_SEQUENCE = /\\(u\{[0-9A-Fa-f]+\}|x[0-9A-Fa-f]{1,2}|[0-7]{1,3}|[ntrvef\\$"])/g;

const ESCAPED_LETTERS: Record<string, string> = {
    n: '\n',
    t: '\t',
    r: '\r',
    v: '\v',
    e: '\x1b',
    f: '\f',
    '\\': '\\',
    $: '$',
    '"': '"',
};

const FIXED_TEXT = new Set(['string_content', 'escape_sequence']);

export class StringReader {
    readonly readers: Readers = {
        string: (node) => this.readString(node),
        encapsed_string: (node) => this.readStringWithVariables(node),
    };

    constructor(private readonly nodes: NodeReader) {}

    private readString(node: SyntaxNode): AstNode {
        return { kind: 'string', value: this.withoutQuotes(node.text), loc: locationOf(node) };
    }

    private readStringWithVariables(node: SyntaxNode): AstNode {
        const children = namedChildrenOf(node);
        if (children.every((child) => FIXED_TEXT.has(child.type))) {
            return this.readString(node);
        }

        return {
            kind: 'encapsed_string',
            parts: children.flatMap((child) => this.readPart(child)),
            loc: locationOf(node),
        };
    }

    private readPart(part: SyntaxNode): AstNode[] {
        const loc = locationOf(part);
        switch (part.type) {
            case 'string_content':
                return [{ kind: 'string', value: part.text, loc }];
            case 'escape_sequence':
                return [{ kind: 'string', value: this.decodeEscapes(part.text), loc }];
            case 'variable_name':
                return [{ kind: 'variable', name: variableNameOf(part), loc }];
            default:
                return [this.nodes.expression(part)];
        }
    }

    private withoutQuotes(text: string): string {
        if (text.startsWith("'") && text.endsWith("'")) {
            return text.slice(1, -1).replace(/\\'/g, "'").replace(/\\\\/g, '\\');
        }
        if (text.startsWith('"') && text.endsWith('"')) {
            return this.decodeEscapes(text.slice(1, -1));
        }
        return text;
    }

    private decodeEscapes(text: string): string {
        return text.replace(ESCAPE_SEQUENCE, (_match, code: string) => this.decodeEscape(code));
    }

    private decodeEscape(code: string): string {
        if (code.startsWith('u{')) {
            return String.fromCodePoint(Number.parseInt(code.slice(2, -1), 16));
        }
        if (code.startsWith('x')) {
            return String.fromCharCode(Number.parseInt(code.slice(1), 16));
        }
        if (/^[0-7]/.test(code)) {
            return String.fromCharCode(Number.parseInt(code, 8) & 0xff);
        }
        return ESCAPED_LETTERS[code];
    }
}
