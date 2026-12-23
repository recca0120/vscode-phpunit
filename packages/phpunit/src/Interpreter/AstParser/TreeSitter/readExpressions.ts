import type { Node as SyntaxNode } from '@vscode/tree-sitter-wasm';
import type { ArrayEntryNode, AstNode } from '../AstNode';
import type { PhpReader, Readers } from './PhpReader';
import {
    childrenOf,
    emptyString,
    locationOf,
    namedChildrenOf,
    textOf,
    unsupported,
    variableNameOf,
    zero,
} from './syntaxNode';

const MAGIC_CONSTANTS = new Set(['__DIR__', '__FILE__']);

export const expressionReaders: Readers = {
    name: readMagicConstant,
    integer: (node) => ({ kind: 'number', value: Number(node.text), loc: locationOf(node) }),
    float: (node) => ({ kind: 'float', value: Number(node.text), loc: locationOf(node) }),
    boolean: (node) => ({
        kind: 'boolean',
        value: node.text.toLowerCase() === 'true',
        loc: locationOf(node),
    }),
    null: (node) => ({ kind: 'null', loc: locationOf(node) }),
    variable_name: (node) => ({
        kind: 'variable',
        name: variableNameOf(node),
        loc: locationOf(node),
    }),
    class_constant_access_expression: readClassConstant,
    subscript_expression: readArrayAccess,
    array_creation_expression: readArray,
    binary_expression: readBinary,
    unary_op_expression: readUnary,
    conditional_expression: readConditional,
    parenthesized_expression: (node, php) => readOrEmpty(node.namedChildren[0], php),
    assignment_expression: readAssignment,
    anonymous_function_creation_expression: readClosure,
    anonymous_function: readClosure,
    arrow_function: readArrowFunction,
};

export function readAssignment(node: SyntaxNode, php: PhpReader): AstNode {
    const value = node.childForFieldName('right');

    return {
        kind: 'assignment_expression',
        variable: variableNameOf(node.childForFieldName('left')),
        value: value ? php.expression(value) : zero(),
        loc: locationOf(node),
    };
}

function readOrEmpty(node: SyntaxNode | null | undefined, php: PhpReader): AstNode {
    return node ? php.expression(node) : emptyString();
}

function readMagicConstant(node: SyntaxNode): AstNode {
    return MAGIC_CONSTANTS.has(node.text)
        ? { kind: 'magic_constant', name: node.text, loc: locationOf(node) }
        : unsupported(node);
}

function readClassConstant(node: SyntaxNode): AstNode {
    const [scope, name] = node.namedChildren;

    return {
        kind: 'class_constant_access',
        scope: textOf(scope),
        name: textOf(name),
        loc: locationOf(node),
    };
}

function readArrayAccess(node: SyntaxNode, php: PhpReader): AstNode {
    const [object, index] = node.namedChildren;

    return {
        kind: 'subscript_access_expression',
        object: readOrEmpty(object, php),
        index: readOrEmpty(index, php),
        loc: locationOf(node),
    };
}

function readArray(node: SyntaxNode, php: PhpReader): AstNode {
    const entries = namedChildrenOf(node)
        .filter((child) => child.type === 'array_element_initializer')
        .flatMap((child) => readArrayEntry(child, php));

    return { kind: 'array_creation_expression', entries, loc: locationOf(node) };
}

function readArrayEntry(node: SyntaxNode, php: PhpReader): ArrayEntryNode[] {
    const [first, second] = namedChildrenOf(node);
    if (!first) {
        return [];
    }

    return [
        {
            kind: 'array_element_initializer',
            key: second ? php.expression(first) : undefined,
            value: php.expression(second ?? first),
            loc: locationOf(node),
        },
    ];
}

function readBinary(node: SyntaxNode, php: PhpReader): AstNode {
    return {
        kind: 'binary_expression',
        operator: childrenOf(node).find((child) => !child.isNamed)?.text ?? '.',
        left: readOrEmpty(node.childForFieldName('left'), php),
        right: readOrEmpty(node.childForFieldName('right'), php),
        loc: locationOf(node),
    };
}

function readUnary(node: SyntaxNode, php: PhpReader): AstNode {
    const operand = node.childForFieldName('argument');
    if (!operand) {
        return unsupported(node);
    }

    return {
        kind: 'unary_expression',
        operator: textOf(node.childForFieldName('operator')),
        operand: php.expression(operand),
        loc: locationOf(node),
    };
}

function readConditional(node: SyntaxNode, php: PhpReader): AstNode {
    return {
        kind: 'conditional_expression',
        condition: readOrEmpty(node.childForFieldName('condition'), php),
        consequent: readOrEmpty(node.childForFieldName('body'), php),
        alternate: readOrEmpty(node.childForFieldName('alternative'), php),
        loc: locationOf(node),
    };
}

function readClosure(node: SyntaxNode, php: PhpReader): AstNode {
    const body = node.childForFieldName('body');
    const children = body
        ? namedChildrenOf(body).flatMap(
              (child) => php.statement(child) ?? php.declaration(child) ?? [],
          )
        : [];

    return {
        kind: 'anonymous_function',
        body: { kind: 'compound_statement', children, loc: locationOf(body ?? node) },
        loc: locationOf(node),
    };
}

function readArrowFunction(node: SyntaxNode, php: PhpReader): AstNode {
    const body = node.childForFieldName('body');

    return {
        kind: 'arrow_function',
        body: body
            ? php.expression(body)
            : { kind: 'compound_statement', children: [], loc: locationOf(node) },
        loc: locationOf(node),
    };
}
