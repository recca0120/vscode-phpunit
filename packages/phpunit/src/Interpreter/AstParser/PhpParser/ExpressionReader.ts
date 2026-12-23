import type { ArrayEntryNode, AstNode } from '../AstNode';
import { type PhpReader, type Readers, toLocation } from './PhpReader';
import { emptyString, nameOf, type RawNode } from './rawNode';

export class ExpressionReader {
    private readonly readers: Readers<AstNode | undefined> = {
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
            object: this.php.node(raw.what) ?? emptyString(),
            index: this.php.node(raw.offset) ?? emptyString(),
            loc: toLocation(raw.loc),
        }),
        array: (raw) => ({
            kind: 'array_creation_expression',
            entries: this.php.nodesIn(raw.items) as ArrayEntryNode[],
            loc: toLocation(raw.loc),
        }),
        entry: (raw) => ({
            kind: 'array_element_initializer',
            key: raw.key ? this.php.expression(raw.key) : undefined,
            value: this.php.expression(raw.value),
            loc: toLocation(raw.loc),
        }),
        bin: (raw) => ({
            kind: 'binary_expression',
            operator: raw.type ?? '.',
            left: this.php.expression(raw.left),
            right: this.php.expression(raw.right),
            loc: toLocation(raw.loc),
        }),
        unary: (raw) => ({
            kind: 'unary_expression',
            operator: raw.type,
            operand: this.php.expression(raw.what),
            loc: toLocation(raw.loc),
        }),
        retif: (raw) => ({
            kind: 'conditional_expression',
            condition: this.php.expression(raw.test),
            consequent: this.php.expression(raw.trueExpr),
            alternate: this.php.expression(raw.falseExpr),
            loc: toLocation(raw.loc),
        }),
        parenthesis: (raw) => this.php.node(raw.inner),
        assign: (raw) => this.readAssignment(raw),
        yield: (raw) => this.readYield(raw),
        include: (raw) => ({
            kind: 'include_expression',
            path: this.php.expression(raw.target),
            loc: toLocation(raw.loc),
        }),
        closure: (raw) => this.readClosure(raw),
        arrowfunc: (raw) => this.readArrowFunction(raw),
    };

    constructor(private readonly php: PhpReader) {}

    read(raw: RawNode) {
        return this.readers[raw.kind]?.(raw);
    }

    readAssignment(raw: RawNode): AstNode {
        return {
            kind: 'assignment_expression',
            operator: raw.operator !== '=' ? raw.operator : undefined,
            variable: nameOf(raw.left),
            value: this.php.expression(raw.right),
            loc: toLocation(this.php.source.withoutLastSemicolon(raw.loc)),
        };
    }

    private readYield(raw: RawNode): AstNode {
        return {
            kind: 'yield_expression',
            key: raw.key ? this.php.expression(raw.key) : undefined,
            value: raw.value ? this.php.expression(raw.value) : undefined,
            loc: toLocation(this.php.source.withoutLastSemicolon(raw.loc)),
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
                    (child) => this.php.statement(child) ?? this.php.node(child) ?? [],
                ),
                loc: toLocation(raw.body?.loc ?? raw.loc),
            },
            loc: toLocation(raw.loc),
        };
    }

    private readArrowFunction(raw: RawNode): AstNode {
        return {
            kind: 'arrow_function',
            body: this.php.node(raw.body) ?? {
                kind: 'compound_statement',
                children: [],
                loc: toLocation(raw.loc),
            },
            loc: toLocation(raw.loc),
        };
    }
}
