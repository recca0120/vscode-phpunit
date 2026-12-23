import type { AstNode } from '../AstNode';
import { type PhpReader, type Readers, toLocation } from './PhpReader';
import { nameOf, optionalNameOf, type RawNode } from './rawNode';
import { classReaders } from './readClasses';
import { readYield } from './readExpressions';

export const declarationReaders: Readers = {
    ...classReaders,
    program: readProgram,
    namespace: readNamespace,
    usegroup: readImports,
    expressionstatement: readExpressionStatement,
    block: (raw, php) => ({
        kind: 'compound_statement',
        children: php.nodesIn(raw.children),
        loc: toLocation(raw.loc),
    }),
};

export function readProgram(raw: RawNode, php: PhpReader): AstNode {
    return { kind: 'program', children: php.nodesIn(raw.children), loc: toLocation(raw.loc) };
}

function readNamespace(raw: RawNode, php: PhpReader): AstNode {
    return {
        kind: 'namespace_definition',
        name: nameOf(raw.name),
        children: php.nodesIn(raw.children),
        loc: toLocation(raw.withBrackets ? raw.loc : php.source.untilFirstSemicolon(raw.loc)),
    };
}

function readImports(raw: RawNode, php: PhpReader): AstNode {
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
        loc: toLocation(php.source.withNextSemicolon(raw.loc)),
    };
}

function readExpressionStatement(raw: RawNode, php: PhpReader): AstNode {
    if (raw.expression?.kind === 'yield') {
        return readYield(raw.expression, php);
    }

    return {
        kind: 'expression_statement',
        expression: php.node(raw.expression) ?? {
            kind: 'unsupported_expression',
            loc: toLocation(raw.loc),
        },
        loc: toLocation(raw.loc),
    };
}
