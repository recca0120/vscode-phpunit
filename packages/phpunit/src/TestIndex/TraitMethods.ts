import type { TraitAdaptation } from '../Interpreter/types';
import type { ClassInfo } from '../TestParser/ClassInfo';
import type { TestDefinition } from '../types';
import type { ClassRegistry } from './ClassRegistry';

type MethodFromTrait = { trait: string; method: TestDefinition };

const byName = (methods: TestDefinition[]): [string, TestDefinition][] =>
    methods.flatMap((method) => (method.methodName ? [[method.methodName, method]] : []));

export class TraitMethods {
    constructor(private readonly registry: ClassRegistry) {}

    of(info: ClassInfo, visitedTraits = new Set<string>()): TestDefinition[] {
        const methods = this.collect(info, visitedTraits);
        for (const rule of info.traitAdaptations) {
            if (rule.kind === 'insteadof') {
                this.choosePreferred(methods, rule);
            }
        }
        for (const rule of info.traitAdaptations) {
            if (rule.kind === 'as') {
                this.addAlias(methods, rule);
            }
        }

        return [...methods.values()].map(({ method }) => method);
    }

    private collect(info: ClassInfo, visitedTraits: Set<string>): Map<string, MethodFromTrait> {
        const methods = new Map<string, MethodFromTrait>();
        for (const trait of info.traitFQNs) {
            if (visitedTraits.has(trait)) {
                continue;
            }
            visitedTraits.add(trait);
            this.addMethodsOf(trait, methods, visitedTraits);
        }

        return methods;
    }

    private addMethodsOf(
        trait: string,
        methods: Map<string, MethodFromTrait>,
        visitedTraits: Set<string>,
    ): void {
        const info = this.registry.get(trait);
        if (!info) {
            return;
        }

        const nested = this.of(info, visitedTraits);
        for (const [name, method] of byName(nested)) {
            if (!methods.has(name)) {
                methods.set(name, { trait, method });
            }
        }
        for (const [name, method] of byName(info.methods)) {
            methods.set(name, { trait, method });
        }
    }

    private choosePreferred(
        methods: Map<string, MethodFromTrait>,
        { trait, method: name, instead }: TraitAdaptation,
    ): void {
        const current = methods.get(name);
        if (!trait || !instead || !current || ![trait, ...instead].includes(current.trait)) {
            return;
        }

        const method = this.findMethod(trait, name);
        if (method) {
            methods.set(name, { trait, method });
        }
    }

    private addAlias(
        methods: Map<string, MethodFromTrait>,
        { trait, method: name, alias }: TraitAdaptation,
    ): void {
        const original = trait ? this.findMethod(trait, name) : methods.get(name)?.method;
        if (!alias || !original) {
            return;
        }

        const label = original.label === original.methodName ? alias : original.label;
        methods.set(alias, {
            trait: trait ?? '',
            method: { ...original, methodName: alias, label },
        });
    }

    private findMethod(trait: string, name: string): TestDefinition | undefined {
        return this.registry.get(trait)?.methods.find(({ methodName }) => methodName === name);
    }
}
