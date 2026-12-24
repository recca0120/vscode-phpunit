import { PHPUNIT_TESTCASE_FQN } from '../constants';
import { TestIdentifierFactory } from '../TestIdentifier/TestIdentifierFactory';
import type { ClassInfo } from '../TestParser/ClassInfo';
import { type TestDefinition, TestType } from '../types';
import type { ClassRegistry } from './ClassRegistry';
import { TraitMethods } from './TraitMethods';

export class InheritanceResolver {
    private readonly traitMethods: TraitMethods;

    constructor(private readonly registry: ClassRegistry) {
        this.traitMethods = new TraitMethods(registry);
    }

    mayExtendTestCase(classFQN: string): boolean {
        const visited = new Set<string>();
        let current = classFQN;
        while (current !== PHPUNIT_TESTCASE_FQN) {
            const info = this.registry.get(current);
            if (!info) {
                return true;
            }
            if (!info.parentFQN || visited.has(current)) {
                return false;
            }
            visited.add(current);
            current = info.parentFQN;
        }

        return true;
    }

    inheritedMethods(classFQN: string): TestDefinition[] {
        const methods = new Map<string, TestDefinition>();
        for (const member of this.familyOf(classFQN)) {
            for (const method of [...member.methods, ...this.traitMethods.of(member)]) {
                if (method.methodName && !methods.has(method.methodName)) {
                    methods.set(method.methodName, method);
                }
            }
        }

        return [...methods.values()];
    }

    resolve(tests: TestDefinition[]): TestDefinition[] {
        return tests.flatMap((test) =>
            test.type === TestType.class ? this.resolveClass(test) : this.resolveGroup(test),
        );
    }

    private *familyOf(classFQN: string): Generator<ClassInfo> {
        const visited = new Set<string>();
        let current: string | undefined = classFQN;
        while (current && !visited.has(current)) {
            visited.add(current);
            const info = this.registry.get(current);
            if (!info) {
                return;
            }
            yield info;
            current = info.parentFQN;
        }
    }

    private resolveGroup(test: TestDefinition): TestDefinition[] {
        if (!test.children) {
            return [test];
        }

        const children = this.resolve(test.children);
        return children.length > 0 ? [{ ...test, children }] : [];
    }

    private resolveClass(test: TestDefinition): TestDefinition[] {
        if (!test.classFQN) {
            return [test];
        }
        if (!this.mayExtendTestCase(test.classFQN)) {
            return [];
        }

        const children = test.children ?? [];
        const ownNames = new Set(children.map(({ methodName }) => methodName));
        const inherited = this.inheritedMethods(test.classFQN)
            .filter(({ methodName }) => !ownNames.has(methodName))
            .map((method) => this.moveToClass(method, test));

        return [{ ...test, children: [...children, ...inherited] }];
    }

    private moveToClass(method: TestDefinition, cls: TestDefinition): TestDefinition {
        const moved = {
            ...method,
            file: cls.file,
            classFQN: cls.classFQN,
            namespace: cls.namespace,
            className: cls.className,
            start: cls.start,
            end: cls.end,
        };

        return { ...moved, id: TestIdentifierFactory.create(cls.classFQN ?? '').uniqueId(moved) };
    }
}
