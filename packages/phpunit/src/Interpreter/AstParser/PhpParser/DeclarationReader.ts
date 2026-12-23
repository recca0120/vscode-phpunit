import type { AstNode } from '../AstNode';
import type { NodeReader, Readers } from './NodeReader';
import { nameOf, optionalNameOf, type RawNode, toLocation } from './rawNode';

export class DeclarationReader {
    readonly readers: Readers = {
        program: (raw) => this.readProgram(raw),
        namespace: (raw) => this.readNamespace(raw),
        usegroup: (raw) => this.readImports(raw),
        expressionstatement: (raw) => this.readExpressionStatement(raw),
        block: (raw) => ({
            kind: 'compound_statement',
            children: this.nodes.readAll(raw.children),
            loc: toLocation(raw.loc),
        }),
    };

    constructor(private readonly nodes: NodeReader) {}

    readProgram(raw: RawNode): AstNode {
        return {
            kind: 'program',
            children: this.nodes.readAll(raw.children),
            loc: toLocation(raw.loc),
        };
    }

    private readNamespace(raw: RawNode): AstNode {
        return {
            kind: 'namespace_definition',
            name: nameOf(raw.name),
            children: this.nodes.readAll(raw.children),
            loc: toLocation(
                raw.withBrackets ? raw.loc : this.nodes.source.untilFirstSemicolon(raw.loc),
            ),
        };
    }

    private readImports(raw: RawNode): AstNode {
        const prefix = raw.name ? `${nameOf(raw.name)}\\` : '';
        const items: RawNode[] = raw.items ?? [];

        return {
            kind: 'namespace_use_declaration',
            items: items.map((item) => ({
                kind: 'namespace_use_clause',
                name: `${prefix}${nameOf(item.name)}`,
                alias: optionalNameOf(item.alias),
                loc: toLocation(item.loc),
            })),
            loc: toLocation(this.nodes.source.withNextSemicolon(raw.loc)),
        };
    }

    private readExpressionStatement(raw: RawNode): AstNode {
        if (raw.expression?.kind === 'yield') {
            return this.nodes.expression(raw.expression);
        }

        return {
            kind: 'expression_statement',
            expression: this.nodes.read(raw.expression) ?? {
                kind: 'unsupported_expression',
                loc: toLocation(raw.loc),
            },
            loc: toLocation(raw.loc),
        };
    }
}
