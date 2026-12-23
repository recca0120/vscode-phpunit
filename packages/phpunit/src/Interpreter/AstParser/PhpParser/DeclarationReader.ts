import type { AstNode } from '../AstNode';
import { type PhpReader, type Readers, toLocation } from './PhpReader';
import { nameOf, optionalNameOf, type RawNode } from './rawNode';

export class DeclarationReader {
    private readonly readers: Readers = {
        program: (raw) => this.readProgram(raw),
        namespace: (raw) => this.readNamespace(raw),
        usegroup: (raw) => this.readImports(raw),
        expressionstatement: (raw) => this.readExpressionStatement(raw),
        block: (raw) => ({
            kind: 'compound_statement',
            children: this.php.nodesIn(raw.children),
            loc: toLocation(raw.loc),
        }),
    };

    constructor(private readonly php: PhpReader) {}

    read(raw: RawNode) {
        return this.readers[raw.kind]?.(raw);
    }

    readProgram(raw: RawNode): AstNode {
        return {
            kind: 'program',
            children: this.php.nodesIn(raw.children),
            loc: toLocation(raw.loc),
        };
    }

    private readNamespace(raw: RawNode): AstNode {
        return {
            kind: 'namespace_definition',
            name: nameOf(raw.name),
            children: this.php.nodesIn(raw.children),
            loc: toLocation(
                raw.withBrackets ? raw.loc : this.php.source.untilFirstSemicolon(raw.loc),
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
            loc: toLocation(this.php.source.withNextSemicolon(raw.loc)),
        };
    }

    private readExpressionStatement(raw: RawNode): AstNode {
        if (raw.expression?.kind === 'yield') {
            return this.php.expression(raw.expression);
        }

        return {
            kind: 'expression_statement',
            expression: this.php.node(raw.expression) ?? {
                kind: 'unsupported_expression',
                loc: toLocation(raw.loc),
            },
            loc: toLocation(raw.loc),
        };
    }
}
