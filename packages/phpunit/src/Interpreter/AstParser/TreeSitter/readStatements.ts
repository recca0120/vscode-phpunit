import type { Node as SyntaxNode } from '@vscode/tree-sitter-wasm';
import type {
    AstNode,
    ForeachStatementNode,
    ForStatementNode,
    WhileStatementNode,
} from '../AstNode';
import type { PhpReader, Readers } from './PhpReader';
import { readAssignment } from './readExpressions';
import {
    childrenOf,
    emptyString,
    findChild,
    locationOf,
    namedChildrenOf,
    variableNameOf,
    zero,
} from './syntaxNode';

type Condition = WhileStatementNode['condition'];

export const statementReaders: Readers<AstNode | undefined> = {
    return_statement: readReturn,
    for_statement: readFor,
    foreach_statement: readForeach,
    while_statement: readWhile,
    if_statement: readIf,
    break_statement: (node) => ({ kind: 'break_statement', loc: locationOf(node) }),
    continue_statement: (node) => ({ kind: 'continue_statement', loc: locationOf(node) }),
    expression_statement: readExpressionStatement,
};

const expressionStatementReaders: Readers = {
    assignment_expression: readAssignment,
    augmented_assignment_expression: readAssignmentWithOperator,
    update_expression: readUpdate,
    yield_expression: readYield,
};

function readExpressionStatement(node: SyntaxNode, php: PhpReader): AstNode | undefined {
    const expression = node.namedChildren[0];

    return expression ? expressionStatementReaders[expression.type]?.(expression, php) : undefined;
}

function readReturn(node: SyntaxNode, php: PhpReader): AstNode {
    const value = node.namedChildren[0];

    return {
        kind: 'return_statement',
        value: value ? php.expression(value) : undefined,
        loc: locationOf(node),
    };
}

function readFor(node: SyntaxNode, php: PhpReader): AstNode {
    const start = findLastChild(node, 'assignment_expression');
    const test = findLastChild(node, 'binary_expression');
    const step = findLastChild(node, 'update_expression');

    return {
        kind: 'for_statement',
        init: start && readForStart(start, php),
        condition: test && readCondition(test, php),
        update: step && readForStep(step),
        body: php.statementsIn(node.childForFieldName('body')),
        loc: locationOf(node),
    };
}

function findLastChild(node: SyntaxNode, type: string): SyntaxNode | undefined {
    return childrenOf(node)
        .filter((child) => child.type === type)
        .pop();
}

function readForStart(node: SyntaxNode, php: PhpReader): ForStatementNode['init'] {
    const left = node.childForFieldName('left');
    const right = node.childForFieldName('right');
    if (!left || !right) {
        return undefined;
    }

    return { variable: variableNameOf(left), value: php.expression(right) };
}

function readForStep(node: SyntaxNode): ForStatementNode['update'] {
    const variable = node.namedChildren[0];
    if (!variable) {
        return undefined;
    }

    return {
        variable: variableNameOf(variable),
        operator: node.text.endsWith('++') ? '++' : '--',
    };
}

function readCondition(node: SyntaxNode, php: PhpReader): Condition | undefined {
    const left = node.childForFieldName('left');
    const operator = node.childForFieldName('operator');
    const right = node.childForFieldName('right');
    if (!left || !operator || !right) {
        return undefined;
    }

    return {
        variable: variableNameOf(left),
        operator: operator.text,
        value: php.expression(right),
    };
}

function readForeach(node: SyntaxNode, php: PhpReader): AstNode {
    const children = childrenOf(node);
    const asWord = children.findIndex((child) => child.type === 'as');
    const beforeAs = asWord === -1 ? children : children.slice(0, asWord);
    const afterAs = asWord === -1 ? [] : children.slice(asWord + 1);
    const source = beforeAs.filter((child) => child.isNamed).pop();

    return {
        kind: 'foreach_statement',
        source: source ? php.expression(source) : emptyString(),
        ...readForeachVariables(afterAs),
        body: php.statementsIn(node.childForFieldName('body')),
        loc: locationOf(node),
    };
}

function readForeachVariables(
    nodes: SyntaxNode[],
): Pick<ForeachStatementNode, 'keyVariable' | 'valueVariable'> {
    const target = nodes.find((node) => node.type === 'variable_name' || node.type === 'pair');
    if (target?.type !== 'pair') {
        return { valueVariable: variableNameOf(target) };
    }
    const [key, value] = target.namedChildren;

    return { keyVariable: variableNameOf(key), valueVariable: variableNameOf(value) };
}

function readWhile(node: SyntaxNode, php: PhpReader): AstNode {
    const brackets = findChild(node, 'parenthesized_expression');
    const test = brackets && findChild(brackets, 'binary_expression');

    return {
        kind: 'while_statement',
        condition: (test && readCondition(test, php)) ?? {
            variable: '',
            operator: '<',
            value: zero(),
        },
        body: php.statementsIn(node.childForFieldName('body')),
        loc: locationOf(node),
    };
}

function readIf(node: SyntaxNode, php: PhpReader): AstNode {
    const condition = node.childForFieldName('condition');
    const elseBranch = node.childForFieldName('alternative');

    return {
        kind: 'if_statement',
        condition: condition ? php.expression(condition) : emptyString(),
        body: php.statementsIn(node.childForFieldName('body')),
        elseBody: elseBranch ? php.statementsIn(elseBranch) : undefined,
        loc: locationOf(node),
    };
}

function readAssignmentWithOperator(node: SyntaxNode, php: PhpReader): AstNode {
    const operator = childrenOf(node).find((child) => !child.isNamed)?.type;

    return { ...readAssignment(node, php), operator } as AstNode;
}

function readUpdate(node: SyntaxNode): AstNode {
    return {
        kind: 'update_expression',
        variable: variableNameOf(findChild(node, 'variable_name')),
        operator: node.text.includes('++') ? '++' : '--',
        loc: locationOf(node),
    };
}

function readYield(node: SyntaxNode, php: PhpReader): AstNode {
    const children = namedChildrenOf(node);
    const isPair = children.length === 1 && children[0].type === 'array_element_initializer';
    const entry = isPair ? namedChildrenOf(children[0]) : children;
    const [key, value] = entry.length === 2 ? entry : [undefined, entry[0]];

    return {
        kind: 'yield_expression',
        key: key && php.expression(key),
        value: value && php.expression(value),
        loc: locationOf(node),
    };
}
