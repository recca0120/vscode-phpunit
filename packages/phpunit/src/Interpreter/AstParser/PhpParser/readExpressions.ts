import type { ArrayEntryNode, AstNode } from '../AstNode';
import { type PhpReader, type Readers, toLocation } from './PhpReader';
import { emptyString, nameOf, type RawNode } from './rawNode';

export const expressionReaders: Readers<AstNode | undefined> = {
    magic: (raw) => ({ kind: 'magic_constant', name: raw.value, loc: toLocation(raw.loc) }),
    number: readNumber,
    boolean: (raw) => ({
        kind: 'boolean',
        value: raw.value === true,
        loc: toLocation(raw.loc),
    }),
    nullkeyword: (raw) => ({ kind: 'null', loc: toLocation(raw.loc) }),
    variable: (raw) => ({ kind: 'variable', name: nameOf(raw), loc: toLocation(raw.loc) }),
    staticlookup: (raw) => ({
        kind: 'class_constant_access',
        scope: nameOf(raw.what) || (raw.what?.raw ?? ''),
        name: nameOf(raw.offset),
        loc: toLocation(raw.loc),
    }),
    offsetlookup: (raw, php) => ({
        kind: 'subscript_access_expression',
        object: php.node(raw.what) ?? emptyString(),
        index: php.node(raw.offset) ?? emptyString(),
        loc: toLocation(raw.loc),
    }),
    array: (raw, php) => ({
        kind: 'array_creation_expression',
        entries: php.nodesIn(raw.items) as ArrayEntryNode[],
        loc: toLocation(raw.loc),
    }),
    entry: (raw, php) => ({
        kind: 'array_element_initializer',
        key: raw.key ? php.expression(raw.key) : undefined,
        value: php.expression(raw.value),
        loc: toLocation(raw.loc),
    }),
    bin: (raw, php) => ({
        kind: 'binary_expression',
        operator: raw.type ?? '.',
        left: php.expression(raw.left),
        right: php.expression(raw.right),
        loc: toLocation(raw.loc),
    }),
    unary: (raw, php) => ({
        kind: 'unary_expression',
        operator: raw.type,
        operand: php.expression(raw.what),
        loc: toLocation(raw.loc),
    }),
    retif: (raw, php) => ({
        kind: 'conditional_expression',
        condition: php.expression(raw.test),
        consequent: php.expression(raw.trueExpr),
        alternate: php.expression(raw.falseExpr),
        loc: toLocation(raw.loc),
    }),
    parenthesis: (raw, php) => php.node(raw.inner),
    assign: readAssignment,
    yield: readYield,
    include: (raw, php) => ({
        kind: 'include_expression',
        path: php.expression(raw.target),
        loc: toLocation(raw.loc),
    }),
    closure: readClosure,
    arrowfunc: readArrowFunction,
};

export function readAssignment(raw: RawNode, php: PhpReader): AstNode {
    return {
        kind: 'assignment_expression',
        operator: raw.operator !== '=' ? raw.operator : undefined,
        variable: nameOf(raw.left),
        value: php.expression(raw.right),
        loc: toLocation(php.source.withoutLastSemicolon(raw.loc)),
    };
}

export function readYield(raw: RawNode, php: PhpReader): AstNode {
    return {
        kind: 'yield_expression',
        key: raw.key ? php.expression(raw.key) : undefined,
        value: raw.value ? php.expression(raw.value) : undefined,
        loc: toLocation(php.source.withoutLastSemicolon(raw.loc)),
    };
}

function readNumber(raw: RawNode): AstNode {
    const text = String(raw.value ?? 0);
    const isFloat = !/^0[xb]/i.test(text) && /[.e]/i.test(text);

    return {
        kind: isFloat ? 'float' : 'number',
        value: Number(text),
        loc: toLocation(raw.loc),
    };
}

function readClosure(raw: RawNode, php: PhpReader): AstNode {
    const statements: RawNode[] = raw.body?.children ?? [];

    return {
        kind: 'anonymous_function',
        body: {
            kind: 'compound_statement',
            children: statements.flatMap((child) => php.statement(child) ?? php.node(child) ?? []),
            loc: toLocation(raw.body?.loc ?? raw.loc),
        },
        loc: toLocation(raw.loc),
    };
}

function readArrowFunction(raw: RawNode, php: PhpReader): AstNode {
    return {
        kind: 'arrow_function',
        body: php.node(raw.body) ?? {
            kind: 'compound_statement',
            children: [],
            loc: toLocation(raw.loc),
        },
        loc: toLocation(raw.loc),
    };
}
