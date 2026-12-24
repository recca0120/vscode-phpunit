import type { ArrayEntryNode, AstNode } from '../AstNode';
import { defaultText } from '../AstNode';
import type { NodeReader, Readers } from './NodeReader';
import { nameOf, type RawNode, toLocation } from './rawNode';

export class ExpressionReader {
    readonly readers: Readers<AstNode | undefined> = {
        magic: (raw) => ({ kind: 'magic_constant', name: raw.value, loc: toLocation(raw.loc) }),
        number: (raw) => this.readNumber(raw),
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
        offsetlookup: (raw) => ({
            kind: 'subscript_access_expression',
            object: this.nodes.read(raw.what) ?? defaultText(),
            index: this.nodes.read(raw.offset) ?? defaultText(),
            loc: toLocation(raw.loc),
        }),
        array: (raw) => ({
            kind: 'array_creation_expression',
            entries: this.nodes.readAll(raw.items) as ArrayEntryNode[],
            loc: toLocation(raw.loc),
        }),
        entry: (raw) => ({
            kind: 'array_element_initializer',
            key: raw.key ? this.nodes.expression(raw.key) : undefined,
            value: this.nodes.expression(raw.value),
            unpack: raw.unpack || undefined,
            loc: toLocation(raw.loc),
        }),
        bin: (raw) => ({
            kind: 'binary_expression',
            operator: raw.type ?? '.',
            left: this.nodes.expression(raw.left),
            right: this.nodes.expression(raw.right),
            loc: toLocation(raw.loc),
        }),
        unary: (raw) => ({
            kind: 'unary_expression',
            operator: raw.type,
            operand: this.nodes.expression(raw.what),
            loc: toLocation(raw.loc),
        }),
        retif: (raw) => ({
            kind: 'conditional_expression',
            condition: this.nodes.expression(raw.test),
            consequent: this.nodes.expression(raw.trueExpr),
            alternate: this.nodes.expression(raw.falseExpr),
            loc: toLocation(raw.loc),
        }),
        parenthesis: (raw) => this.nodes.read(raw.inner),
        assign: (raw) => this.readAssignment(raw),
        yield: (raw) => this.readYield(raw),
        yieldfrom: (raw) => ({
            kind: 'yield_from_expression',
            source: this.nodes.expression(raw.value),
            loc: toLocation(this.nodes.source.withoutLastSemicolon(raw.loc)),
        }),
        include: (raw) => ({
            kind: 'include_expression',
            path: this.nodes.expression(raw.target),
            loc: toLocation(raw.loc),
        }),
        closure: (raw) => this.readClosure(raw),
        arrowfunc: (raw) => this.readArrowFunction(raw),
    };

    constructor(private readonly nodes: NodeReader) {}

    private readAssignment(raw: RawNode): AstNode {
        return {
            kind: 'assignment_expression',
            operator: raw.operator !== '=' ? raw.operator : undefined,
            variable: nameOf(raw.left),
            value: this.nodes.expression(raw.right),
            loc: toLocation(this.nodes.source.withoutLastSemicolon(raw.loc)),
        };
    }

    private readYield(raw: RawNode): AstNode {
        return {
            kind: 'yield_expression',
            key: raw.key ? this.nodes.expression(raw.key) : undefined,
            value: raw.value ? this.nodes.expression(raw.value) : undefined,
            loc: toLocation(this.nodes.source.withoutLastSemicolon(raw.loc)),
        };
    }

    private readNumber(raw: RawNode): AstNode {
        const text = String(raw.value ?? 0);
        const isFloat = !/^0[xb]/i.test(text) && /[.e]/i.test(text);

        return {
            kind: isFloat ? 'float' : 'number',
            value: Number(text),
            loc: toLocation(raw.loc),
        };
    }

    private readClosure(raw: RawNode): AstNode {
        const statements: RawNode[] = raw.body?.children ?? [];

        return {
            kind: 'anonymous_function',
            body: {
                kind: 'compound_statement',
                children: statements.flatMap(
                    (child) => this.nodes.statement(child) ?? this.nodes.read(child) ?? [],
                ),
                loc: toLocation(raw.body?.loc ?? raw.loc),
            },
            loc: toLocation(raw.loc),
        };
    }

    private readArrowFunction(raw: RawNode): AstNode {
        return {
            kind: 'arrow_function',
            body: this.nodes.read(raw.body) ?? {
                kind: 'compound_statement',
                children: [],
                loc: toLocation(raw.loc),
            },
            loc: toLocation(raw.loc),
        };
    }
}
