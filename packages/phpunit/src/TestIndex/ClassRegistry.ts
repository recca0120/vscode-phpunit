import { sep } from 'node:path';
import type { ClassInfo } from '../TestParser/ClassInfo';
import { withLowerDrive } from '../utils';

const isSameFile = (a: string, b: string) => withLowerDrive(a) === withLowerDrive(b);

const addTo = (index: Map<string, Set<string>>, key: string, classFQN: string) => {
    const members = index.get(key) ?? new Set<string>();
    index.set(key, members);
    members.add(classFQN);
};

const removeFrom = (index: Map<string, Set<string>>, key: string, classFQN: string) => {
    const members = index.get(key);
    if (!members) {
        return;
    }
    members.delete(classFQN);
    if (members.size === 0) {
        index.delete(key);
    }
};

export class ClassRegistry {
    private declarations = new Map<string, ClassInfo[]>();
    private order = new Map<string, number>();
    private nextOrder = 0;
    private byPath = new Map<string, Set<string>>();
    private byParent = new Map<string, Set<string>>();
    private byTrait = new Map<string, Set<string>>();

    clear(): void {
        this.declarations.clear();
        this.order.clear();
        this.byPath.clear();
        this.byParent.clear();
        this.byTrait.clear();
    }

    register(info: ClassInfo): void {
        if (!this.order.has(info.classFQN)) {
            this.order.set(info.classFQN, this.nextOrder++);
        }
        this.declare(info.classFQN, [...this.declaredOutside(info.classFQN, info.uri), info]);
        addTo(this.byPath, withLowerDrive(info.uri), info.classFQN);
    }

    unregisterFile(uri: string): ClassInfo[] {
        const removed = this.declaredIn(uri);
        for (const classFQN of this.byPath.get(withLowerDrive(uri)) ?? []) {
            this.declare(classFQN, this.declaredOutside(classFQN, uri));
        }
        this.byPath.delete(withLowerDrive(uri));

        return removed;
    }

    unregisterPath(uri: string): ClassInfo[] {
        const path = withLowerDrive(uri);
        const folder = `${path}${sep}`;
        const files = [...this.byPath.keys()].filter(
            (file) => file === path || file.startsWith(folder),
        );
        const removed = this.inOrder(
            files.flatMap((file) => this.declaredIn(file).map(({ classFQN }) => classFQN)),
        );
        for (const file of files) {
            this.unregisterFile(file);
        }

        return removed;
    }

    get(classFQN: string): ClassInfo | undefined {
        const declarations = this.declarations.get(classFQN) ?? [];

        return declarations[declarations.length - 1];
    }

    missingAncestors(): string[] {
        return [...this.byParent.keys(), ...this.byTrait.keys()].filter((fqn) => !this.get(fqn));
    }

    declaredIn(uri: string): ClassInfo[] {
        return this.inOrder(this.byPath.get(withLowerDrive(uri)) ?? []).filter((info) =>
            isSameFile(info.uri, uri),
        );
    }

    childrenOf(classFQN: string): ClassInfo[] {
        return this.inOrder(this.byParent.get(classFQN) ?? []);
    }

    usersOf(traitFQN: string): ClassInfo[] {
        return this.inOrder(this.byTrait.get(traitFQN) ?? []);
    }

    dependentsOf(classes: ClassInfo[]): ClassInfo[] {
        const dependents = new Map<string, ClassInfo>();
        const pending = [...classes];
        for (let classInfo = pending.shift(); classInfo; classInfo = pending.shift()) {
            for (const dependent of [
                ...this.childrenOf(classInfo.classFQN),
                ...this.usersOf(classInfo.classFQN),
            ]) {
                if (dependents.has(dependent.classFQN)) {
                    continue;
                }
                dependents.set(dependent.classFQN, dependent);
                pending.push(dependent);
            }
        }

        return [...dependents.values()];
    }

    private declaredOutside(classFQN: string, uri: string): ClassInfo[] {
        return (this.declarations.get(classFQN) ?? []).filter((info) => !isSameFile(info.uri, uri));
    }

    private declare(classFQN: string, declarations: ClassInfo[]): void {
        const previous = this.get(classFQN);
        if (previous) {
            this.unindex(previous);
        }
        if (declarations.length === 0) {
            this.declarations.delete(classFQN);
            this.order.delete(classFQN);
            return;
        }
        this.declarations.set(classFQN, declarations);
        this.index(declarations[declarations.length - 1]);
    }

    private index({ classFQN, parentFQN, traitFQNs }: ClassInfo): void {
        if (parentFQN) {
            addTo(this.byParent, parentFQN, classFQN);
        }
        for (const traitFQN of traitFQNs) {
            addTo(this.byTrait, traitFQN, classFQN);
        }
    }

    private unindex({ classFQN, parentFQN, traitFQNs }: ClassInfo): void {
        if (parentFQN) {
            removeFrom(this.byParent, parentFQN, classFQN);
        }
        for (const traitFQN of traitFQNs) {
            removeFrom(this.byTrait, traitFQN, classFQN);
        }
    }

    private inOrder(classFQNs: Iterable<string>): ClassInfo[] {
        return [...new Set(classFQNs)]
            .sort((a, b) => (this.order.get(a) ?? 0) - (this.order.get(b) ?? 0))
            .flatMap((classFQN) => this.get(classFQN) ?? []);
    }
}
