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

    isSkipped(): boolean {
        return this.skips().length > 0;
    }

    skipReason(): string | undefined {
        return this.firstDefined(this.skips().map((skip) => this.readSkipReason(skip)));
    }

    conditionalSkip(): 'onCi' | 'locally' | undefined {
        const call = this.calls.find(({ name }) => name === 'skipOnCi' || name === 'skipLocally');
        if (!call) {
            return undefined;
        }

        return call.name === 'skipOnCi' ? 'onCi' : 'locally';
    }

    isTodo(): boolean {
        return this.named('todo').length > 0;
    }

    todoAssignee(): string | undefined {
        return this.todoDetail('assignee');
    }

    todoIssue(): string | undefined {
        return this.todoDetail('issue');
    }

    isOnly(): boolean {
        return this.named('only').length > 0;
    }

    groups(): string[] {
        return this.named('group')
            .flatMap((call) => call.arguments.map(unwrapArgument))
            .flatMap((argument) => (argument?.kind === 'string' ? [argument.value] : []));
    }

    private named(name: string): CallNode[] {
        return this.calls.filter((call) => call.name === name);
    }

    private skips(): CallNode[] {
        return this.named('skip').filter((call) => !this.isTurnedOff(call));
    }

    private todoDetail(name: string): string | undefined {
        return this.firstDefined(
            this.named('todo').map((call) => this.readNamedArgument(call, name)),
        );
    }

    private firstDefined<T>(values: (T | undefined)[]): T | undefined {
        return values.find((value) => value !== undefined);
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

    private readNamedArgument(call: CallNode, name: string): string | undefined {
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
