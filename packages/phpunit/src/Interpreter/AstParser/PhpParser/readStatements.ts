import type { AstNode, ForStatementNode, WhileStatementNode } from '../AstNode';
import { type PhpReader, type Readers, toLocation } from './PhpReader';
import { emptyString, nameOf, optionalNameOf, type RawNode, zero } from './rawNode';
import { readAssignment, readYield } from './readExpressions';

type Condition = WhileStatementNode['condition'];

export const statementReaders: Readers<AstNode | undefined> = {
    return: readReturn,
    for: readFor,
    foreach: readForeach,
    while: readWhile,
    if: readIf,
    break: (raw) => ({ kind: 'break_statement', loc: toLocation(raw.loc) }),
    continue: (raw) => ({ kind: 'continue_statement', loc: toLocation(raw.loc) }),
    expressionstatement: readExpressionStatement,
};

const expressionStatementReaders: Readers = {
    assign: readAssignment,
    pre: readUpdate,
    post: readUpdate,
    yield: readYield,
};

function readExpressionStatement({ expression }: RawNode, php: PhpReader): AstNode | undefined {
    return expressionStatementReaders[expression?.kind]?.(expression, php);
}

function readReturn(raw: RawNode, php: PhpReader): AstNode {
    return {
        kind: 'return_statement',
        value: php.node(raw.expr),
        loc: toLocation(raw.loc),
    };
}

function readBody({ body }: RawNode, php: PhpReader): AstNode[] {
    return php.statementsIn(body && body.kind !== 'block' ? { children: [body] } : body);
}

function readFor(raw: RawNode, php: PhpReader): AstNode {
    const [test] = raw.test ?? [];

    return {
        kind: 'for_statement',
        init: readForStart(raw, php),
        condition: test && readCondition(test, php),
        update: readForStep(raw),
        body: readBody(raw, php),
        loc: toLocation(raw.loc),
    };
}

function readForStart(raw: RawNode, php: PhpReader): ForStatementNode['init'] {
    const [start] = raw.init ?? [];
    if (start?.kind !== 'assign') {
        return undefined;
    }

    return { variable: nameOf(start.left), value: php.expression(start.right) };
}

function readForStep(raw: RawNode): ForStatementNode['update'] {
    const [step] = raw.increment ?? [];
    if (step?.kind !== 'post' && step?.kind !== 'pre') {
        return undefined;
    }

    return { variable: nameOf(step.what), operator: stepOperator(step) };
}

function stepOperator(raw: RawNode): string {
    return raw.type === '+' ? '++' : '--';
}

function readCondition(test: RawNode, php: PhpReader): Condition {
    return {
        variable: nameOf(test.left),
        operator: test.type ?? test.operator ?? '<',
        value: php.expression(test.right),
    };
}

function readForeach(raw: RawNode, php: PhpReader): AstNode {
    return {
        kind: 'foreach_statement',
        source: php.node(raw.source) ?? emptyString(),
        valueVariable: nameOf(raw.value),
        keyVariable: optionalNameOf(raw.key),
        body: readBody(raw, php),
        loc: toLocation(raw.loc),
    };
}

function readWhile(raw: RawNode, php: PhpReader): AstNode {
    return {
        kind: 'while_statement',
        condition:
            raw.test?.kind === 'bin'
                ? readCondition(raw.test, php)
                : { variable: '', operator: '<', value: zero() },
        body: readBody(raw, php),
        loc: toLocation(raw.loc),
    };
}

function readIf(raw: RawNode, php: PhpReader): AstNode {
    return {
        kind: 'if_statement',
        condition: php.node(raw.test) ?? emptyString(),
        body: readBody(raw, php),
        elseBody: raw.alternate ? readBody(raw.alternate, php) : undefined,
        loc: toLocation(raw.loc),
    };
}

function readUpdate(raw: RawNode): AstNode {
    return {
        kind: 'update_expression',
        variable: nameOf(raw.what),
        operator: stepOperator(raw),
        loc: toLocation(raw.loc),
    };
}
