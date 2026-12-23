import type { AstNode, ForStatementNode, WhileStatementNode } from '../AstNode';
import { type PhpReader, type Readers, toLocation } from './PhpReader';
import { emptyString, nameOf, optionalNameOf, type RawNode, zero } from './rawNode';

type Condition = WhileStatementNode['condition'];

export class StatementReader {
    private readonly readers: Readers<AstNode | undefined> = {
        return: (raw) => this.readReturn(raw),
        for: (raw) => this.readFor(raw),
        foreach: (raw) => this.readForeach(raw),
        while: (raw) => this.readWhile(raw),
        if: (raw) => this.readIf(raw),
        break: (raw) => ({ kind: 'break_statement', loc: toLocation(raw.loc) }),
        continue: (raw) => ({ kind: 'continue_statement', loc: toLocation(raw.loc) }),
        expressionstatement: (raw) => this.readExpressionStatement(raw),
    };

    private readonly expressionReaders: Readers = {
        assign: (raw) => this.php.expression(raw),
        pre: (raw) => this.readUpdate(raw),
        post: (raw) => this.readUpdate(raw),
        yield: (raw) => this.php.expression(raw),
    };

    constructor(private readonly php: PhpReader) {}

    read(raw: RawNode) {
        return this.readers[raw.kind]?.(raw);
    }

    private readExpressionStatement({ expression }: RawNode): AstNode | undefined {
        return this.expressionReaders[expression?.kind]?.(expression);
    }

    private readReturn(raw: RawNode): AstNode {
        return {
            kind: 'return_statement',
            value: this.php.node(raw.expr),
            loc: toLocation(raw.loc),
        };
    }

    private readBody({ body }: RawNode): AstNode[] {
        return this.php.statementsIn(body && body.kind !== 'block' ? { children: [body] } : body);
    }

    private readFor(raw: RawNode): AstNode {
        const [test] = raw.test ?? [];

        return {
            kind: 'for_statement',
            init: this.readForStart(raw),
            condition: test && this.readCondition(test),
            update: this.readForStep(raw),
            body: this.readBody(raw),
            loc: toLocation(raw.loc),
        };
    }

    private readForStart(raw: RawNode): ForStatementNode['init'] {
        const [start] = raw.init ?? [];
        if (start?.kind !== 'assign') {
            return undefined;
        }

        return { variable: nameOf(start.left), value: this.php.expression(start.right) };
    }

    private readForStep(raw: RawNode): ForStatementNode['update'] {
        const [step] = raw.increment ?? [];
        if (step?.kind !== 'post' && step?.kind !== 'pre') {
            return undefined;
        }

        return { variable: nameOf(step.what), operator: this.stepOperator(step) };
    }

    private stepOperator(raw: RawNode): string {
        return raw.type === '+' ? '++' : '--';
    }

    private readCondition(test: RawNode): Condition {
        return {
            variable: nameOf(test.left),
            operator: test.type ?? test.operator ?? '<',
            value: this.php.expression(test.right),
        };
    }

    private readForeach(raw: RawNode): AstNode {
        return {
            kind: 'foreach_statement',
            source: this.php.node(raw.source) ?? emptyString(),
            valueVariable: nameOf(raw.value),
            keyVariable: optionalNameOf(raw.key),
            body: this.readBody(raw),
            loc: toLocation(raw.loc),
        };
    }

    private readWhile(raw: RawNode): AstNode {
        return {
            kind: 'while_statement',
            condition:
                raw.test?.kind === 'bin'
                    ? this.readCondition(raw.test)
                    : { variable: '', operator: '<', value: zero() },
            body: this.readBody(raw),
            loc: toLocation(raw.loc),
        };
    }

    private readIf(raw: RawNode): AstNode {
        return {
            kind: 'if_statement',
            condition: this.php.node(raw.test) ?? emptyString(),
            body: this.readBody(raw),
            elseBody: raw.alternate ? this.readBody({ ...raw, body: raw.alternate }) : undefined,
            loc: toLocation(raw.loc),
        };
    }

    private readUpdate(raw: RawNode): AstNode {
        return {
            kind: 'update_expression',
            variable: nameOf(raw.what),
            operator: this.stepOperator(raw),
            loc: toLocation(raw.loc),
        };
    }
}
