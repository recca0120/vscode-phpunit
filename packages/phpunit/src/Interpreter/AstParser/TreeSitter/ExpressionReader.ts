import type { Node as SyntaxNode } from '@vscode/tree-sitter-wasm';
import type { ArrayEntryNode, AstNode } from '../AstNode';
import { defaultNumber, defaultText } from '../AstNode';
import type { NodeReader, Readers } from './NodeReader';
import {
    childrenOf,
    locationOf,
    namedChildrenOf,
    textOf,
    unsupported,
    variableNameOf,
} from './syntaxNode';

const MAGIC_CONSTANTS = new Set(['__DIR__', '__FILE__']);

export class ExpressionReader {
    readonly readers: Readers = {
        name: (node) => this.readMagicConstant(node),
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
        class_constant_access_expression: (node) => this.readClassConstant(node),
        subscript_expression: (node) => this.readArrayAccess(node),
        array_creation_expression: (node) => this.readArray(node),
        binary_expression: (node) => this.readBinary(node),
        unary_op_expression: (node) => this.readUnary(node),
        conditional_expression: (node) => this.readConditional(node),
        parenthesized_expression: (node) => this.readOrEmpty(node.namedChildren[0]),
        assignment_expression: (node) => this.readAssignment(node),
        anonymous_function_creation_expression: (node) => this.readClosure(node),
        anonymous_function: (node) => this.readClosure(node),
        arrow_function: (node) => this.readArrowFunction(node),
    };

    constructor(private readonly nodes: NodeReader) {}

    readAssignment(node: SyntaxNode): AstNode {
        const value = node.childForFieldName('right');

        return {
            kind: 'assignment_expression',
            variable: variableNameOf(node.childForFieldName('left')),
            value: value ? this.nodes.expression(value) : defaultNumber(),
            loc: locationOf(node),
        };
    }

    private readOrEmpty(node: SyntaxNode | null | undefined): AstNode {
        return node ? this.nodes.expression(node) : defaultText();
    }

    private readMagicConstant(node: SyntaxNode): AstNode {
        return MAGIC_CONSTANTS.has(node.text)
            ? { kind: 'magic_constant', name: node.text, loc: locationOf(node) }
            : unsupported(node);
    }

    private readClassConstant(node: SyntaxNode): AstNode {
        const [scope, name] = node.namedChildren;

        return {
            kind: 'class_constant_access',
            scope: textOf(scope),
            name: textOf(name),
            loc: locationOf(node),
        };
    }

    private readArrayAccess(node: SyntaxNode): AstNode {
        const [object, index] = node.namedChildren;

        return {
            kind: 'subscript_access_expression',
            object: this.readOrEmpty(object),
            index: this.readOrEmpty(index),
            loc: locationOf(node),
        };
    }

    private readArray(node: SyntaxNode): AstNode {
        const entries = namedChildrenOf(node)
            .filter((child) => child.type === 'array_element_initializer')
            .flatMap((child) => this.readArrayEntry(child));

        return { kind: 'array_creation_expression', entries, loc: locationOf(node) };
    }

    private readArrayEntry(node: SyntaxNode): ArrayEntryNode[] {
        const [first, second] = namedChildrenOf(node);
        if (!first) {
            return [];
        }
        if (first.type === 'variadic_unpacking') {
            return [
                {
                    kind: 'array_element_initializer',
                    value: this.readOrEmpty(namedChildrenOf(first)[0]),
                    unpack: true,
                    loc: locationOf(node),
                },
            ];
        }

        return [
            {
                kind: 'array_element_initializer',
                key: second ? this.nodes.expression(first) : undefined,
                value: this.nodes.expression(second ?? first),
                loc: locationOf(node),
            },
        ];
    }

    private readBinary(node: SyntaxNode): AstNode {
        return {
            kind: 'binary_expression',
            operator: childrenOf(node).find((child) => !child.isNamed)?.text ?? '.',
            left: this.readOrEmpty(node.childForFieldName('left')),
            right: this.readOrEmpty(node.childForFieldName('right')),
            loc: locationOf(node),
        };
    }

    private readUnary(node: SyntaxNode): AstNode {
        const operand = node.childForFieldName('argument');
        if (!operand) {
            return unsupported(node);
        }

        return {
            kind: 'unary_expression',
            operator: textOf(node.childForFieldName('operator')),
            operand: this.nodes.expression(operand),
            loc: locationOf(node),
        };
    }

    private readConditional(node: SyntaxNode): AstNode {
        return {
            kind: 'conditional_expression',
            condition: this.readOrEmpty(node.childForFieldName('condition')),
            consequent: this.readOrEmpty(node.childForFieldName('body')),
            alternate: this.readOrEmpty(node.childForFieldName('alternative')),
            loc: locationOf(node),
        };
    }

    private readClosure(node: SyntaxNode): AstNode {
        const body = node.childForFieldName('body');
        const children = body
            ? namedChildrenOf(body).flatMap(
                  (child) => this.nodes.statement(child) ?? this.nodes.declaration(child) ?? [],
              )
            : [];

        return {
            kind: 'anonymous_function',
            body: { kind: 'compound_statement', children, loc: locationOf(body ?? node) },
            loc: locationOf(node),
        };
    }

    private readArrowFunction(node: SyntaxNode): AstNode {
        const body = node.childForFieldName('body');

        return {
            kind: 'arrow_function',
            body: body
                ? this.nodes.expression(body)
                : { kind: 'compound_statement', children: [], loc: locationOf(node) },
            loc: locationOf(node),
        };
    }
}
