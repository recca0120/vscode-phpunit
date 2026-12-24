import type { Node as SyntaxNode } from '@vscode/tree-sitter-wasm';
import type {
    AstNode,
    ForeachStatementNode,
    ForStatementNode,
    WhileStatementNode,
} from '../AstNode';
import { defaultNumber, defaultText } from '../AstNode';
import type { ExpressionReader } from './ExpressionReader';
import type { NodeReader, Readers } from './NodeReader';
import { childrenOf, findChild, locationOf, namedChildrenOf, variableNameOf } from './syntaxNode';

type Condition = WhileStatementNode['condition'];

const BLOCKS = new Set(['compound_statement', 'colon_block']);

export class StatementReader {
    readonly readers: Readers<AstNode | undefined> = {
        return_statement: (node) => this.readReturn(node),
        for_statement: (node) => this.readFor(node),
        foreach_statement: (node) => this.readForeach(node),
        while_statement: (node) => this.readWhile(node),
        if_statement: (node) => this.readIf(node),
        break_statement: (node) => ({ kind: 'break_statement', loc: locationOf(node) }),
        continue_statement: (node) => ({ kind: 'continue_statement', loc: locationOf(node) }),
        expression_statement: (node) => this.readExpressionStatement(node),
    };

    private readonly expressionReaders: Readers = {
        assignment_expression: (node) => this.expressions.readAssignment(node),
        augmented_assignment_expression: (node) => this.readAssignmentWithOperator(node),
        update_expression: (node) => this.readUpdate(node),
        yield_expression: (node) => this.readYield(node),
    };

    constructor(
        private readonly nodes: NodeReader,
        private readonly expressions: ExpressionReader,
    ) {}

    private readExpressionStatement(node: SyntaxNode): AstNode | undefined {
        const expression = node.namedChildren[0];

        return expression ? this.expressionReaders[expression.type]?.(expression) : undefined;
    }

    private readReturn(node: SyntaxNode): AstNode {
        const value = node.namedChildren[0];

        return {
            kind: 'return_statement',
            value: value ? this.nodes.expression(value) : undefined,
            loc: locationOf(node),
        };
    }

    private readBody(node: SyntaxNode): AstNode[] {
        return this.childrenOfField(node, 'body').flatMap((body) =>
            BLOCKS.has(body.type)
                ? this.nodes.statementsIn(body)
                : (this.nodes.statement(body) ?? []),
        );
    }

    private childrenOfField(node: SyntaxNode, field: string): SyntaxNode[] {
        return node.childrenForFieldName(field).filter((child) => child !== null);
    }

    private readFor(node: SyntaxNode): AstNode {
        const start = this.findLastChild(node, 'assignment_expression');
        const test = this.findLastChild(node, 'binary_expression');
        const step = this.findLastChild(node, 'update_expression');

        return {
            kind: 'for_statement',
            init: start && this.readForStart(start),
            condition: test && this.readCondition(test),
            update: step && this.readForStep(step),
            body: this.readBody(node),
            loc: locationOf(node),
        };
    }

    private findLastChild(node: SyntaxNode, type: string): SyntaxNode | undefined {
        return childrenOf(node)
            .filter((child) => child.type === type)
            .pop();
    }

    private readForStart(node: SyntaxNode): ForStatementNode['init'] {
        const left = node.childForFieldName('left');
        const right = node.childForFieldName('right');
        if (!left || !right) {
            return undefined;
        }

        return { variable: variableNameOf(left), value: this.nodes.expression(right) };
    }

    private readForStep(node: SyntaxNode): ForStatementNode['update'] {
        const variable = node.namedChildren[0];
        if (!variable) {
            return undefined;
        }

        return {
            variable: variableNameOf(variable),
            operator: node.text.includes('++') ? '++' : '--',
        };
    }

    private readCondition(node: SyntaxNode): Condition | undefined {
        const left = node.childForFieldName('left');
        const operator = node.childForFieldName('operator');
        const right = node.childForFieldName('right');
        if (!left || !operator || !right) {
            return undefined;
        }

        return {
            variable: variableNameOf(left),
            operator: operator.text,
            value: this.nodes.expression(right),
        };
    }

    private readForeach(node: SyntaxNode): AstNode {
        const children = childrenOf(node);
        const asWord = children.findIndex((child) => child.type === 'as');
        const beforeAs = asWord === -1 ? children : children.slice(0, asWord);
        const afterAs = asWord === -1 ? [] : children.slice(asWord + 1);
        const source = beforeAs.filter((child) => child.isNamed).pop();

        return {
            kind: 'foreach_statement',
            source: source ? this.nodes.expression(source) : defaultText(),
            ...this.readForeachVariables(afterAs),
            body: this.readBody(node),
            loc: locationOf(node),
        };
    }

    private readForeachVariables(
        nodes: SyntaxNode[],
    ): Pick<ForeachStatementNode, 'keyVariable' | 'valueVariable'> {
        const target = nodes.find((node) => node.type === 'variable_name' || node.type === 'pair');
        if (target?.type !== 'pair') {
            return { valueVariable: variableNameOf(target) };
        }
        const [key, value] = target.namedChildren;

        return { keyVariable: variableNameOf(key), valueVariable: variableNameOf(value) };
    }

    private readWhile(node: SyntaxNode): AstNode {
        const brackets = findChild(node, 'parenthesized_expression');
        const test = brackets && findChild(brackets, 'binary_expression');

        return {
            kind: 'while_statement',
            condition: (test && this.readCondition(test)) ?? {
                variable: '',
                operator: '<',
                value: defaultNumber(),
            },
            body: this.readBody(node),
            loc: locationOf(node),
        };
    }

    private readIf(
        node: SyntaxNode,
        alternatives = this.childrenOfField(node, 'alternative'),
    ): AstNode {
        const condition = node.childForFieldName('condition');

        return {
            kind: 'if_statement',
            condition: condition ? this.nodes.expression(condition) : defaultText(),
            body: this.readBody(node),
            elseBody: this.readElse(alternatives),
            loc: locationOf(node),
        };
    }

    private readElse([alternative, ...others]: SyntaxNode[]): AstNode[] | undefined {
        if (!alternative) {
            return undefined;
        }

        return alternative.type === 'else_if_clause'
            ? [this.readIf(alternative, others)]
            : this.readBody(alternative);
    }

    private readAssignmentWithOperator(node: SyntaxNode): AstNode {
        const operator = childrenOf(node).find((child) => !child.isNamed)?.type;

        return { ...this.expressions.readAssignment(node), operator } as AstNode;
    }

    private readUpdate(node: SyntaxNode): AstNode {
        return {
            kind: 'update_expression',
            variable: variableNameOf(findChild(node, 'variable_name')),
            operator: node.text.includes('++') ? '++' : '--',
            loc: locationOf(node),
        };
    }

    private readYield(node: SyntaxNode): AstNode {
        const children = namedChildrenOf(node);
        if (findChild(node, 'yield from')) {
            return {
                kind: 'yield_from_expression',
                source: this.nodes.expression(children[0]),
                loc: locationOf(node),
            };
        }

        const isPair = children.length === 1 && children[0].type === 'array_element_initializer';
        const entry = isPair ? namedChildrenOf(children[0]) : children;
        const [key, value] = entry.length === 2 ? entry : [undefined, entry[0]];

        return {
            kind: 'yield_expression',
            key: key && this.nodes.expression(key),
            value: value && this.nodes.expression(value),
            loc: locationOf(node),
        };
    }
}
