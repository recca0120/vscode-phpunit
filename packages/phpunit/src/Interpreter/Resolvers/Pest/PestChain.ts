import type { PestMarks } from '../../../types';
import type { AstNode, CallNode } from '../../AstParser/AstNode';
import { unwrapArgument } from './arguments';

const TEST_FUNCTIONS = new Set(['test', 'it', 'describe', 'arch']);

export function* walkChain(call: CallNode): Generator<CallNode> {
    for (let current: CallNode | undefined = call; current; current = current.chain) {
        yield current;
    }
}

export class PestChain {
    private constructor(
        readonly root: CallNode,
        private readonly calls: CallNode[],
    ) {}

    static from(call: CallNode): PestChain | undefined {
        const lastToFirst = [...walkChain(call)];
        const root = lastToFirst.find(({ name }) => TEST_FUNCTIONS.has(name));
        if (!root) {
            return undefined;
        }

        return new PestChain(root, lastToFirst.filter((other) => other !== root).reverse());
    }

    names(): string[] {
        return this.calls.map(({ name }) => name).filter((name) => name !== 'with');
    }

    datasets(): AstNode[] {
        return this.named('with').flatMap((call) => call.arguments.slice(0, 1));
    }

    marks(): PestMarks {
        const skips = this.named('skip').filter((call) => !this.isTurnedOff(call));
        const todos = this.named('todo');
        const groups = this.groups();

        return {
            skipped: skips.length > 0 || undefined,
            skipReason: this.firstDefined(skips, (skip) => this.readSkipReason(skip)),
            conditionalSkip: this.conditionalSkip(),
            todo: todos.length > 0 || undefined,
            todoAssignee: this.firstDefined(todos, (todo) => this.readNamed(todo, 'assignee')),
            todoIssue: this.firstDefined(todos, (todo) => this.readNamed(todo, 'issue')),
            only: this.named('only').length > 0 || undefined,
            group: groups.length > 0 ? groups : undefined,
        };
    }

    private conditionalSkip(): PestMarks['conditionalSkip'] {
        const call = this.calls.find(({ name }) => name === 'skipOnCi' || name === 'skipLocally');
        if (!call) {
            return undefined;
        }

        return call.name === 'skipOnCi' ? 'onCi' : 'locally';
    }

    private groups(): string[] {
        return this.named('group')
            .flatMap((call) => call.arguments.map(unwrapArgument))
            .flatMap((argument) => (argument?.kind === 'string' ? [argument.value] : []));
    }

    private named(name: string): CallNode[] {
        return this.calls.filter((call) => call.name === name);
    }

    private firstDefined(
        calls: CallNode[],
        read: (call: CallNode) => string | undefined,
    ): string | undefined {
        return calls.map(read).find((value) => value !== undefined);
    }

    private isTurnedOff(skip: CallNode): boolean {
        const condition = unwrapArgument(skip.arguments[0]);

        return condition?.kind === 'boolean' && !condition.value;
    }

    private readSkipReason(skip: CallNode): string | undefined {
        const [conditionOrReason, reason] = skip.arguments.map(unwrapArgument);
        if (conditionOrReason?.kind === 'string') {
            return conditionOrReason.value;
        }

        return reason?.kind === 'string' ? reason.value : undefined;
    }

    private readNamed(call: CallNode, name: string): string | undefined {
        const value = unwrapArgument(
            call.arguments.find(
                (argument) => argument.kind === 'argument' && argument.name === name,
            ),
        );

        return value?.kind === 'string' || value?.kind === 'number'
            ? String(value.value)
            : undefined;
    }
}
