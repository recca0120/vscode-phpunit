import { sep } from 'node:path';
import type { ClassInfo } from '../TestParser/ClassInfo';
import { Multimap, withLowerDrive } from '../utils';

const isSameFile = (a: string, b: string) => withLowerDrive(a) === withLowerDrive(b);

export class ClassRegistry {
    private declarations = new Map<string, ClassInfo[]>();
    private order = new Map<string, number>();
    private nextOrder = 0;
    private byPath = new Multimap<string, string>();
    private byParent = new Multimap<string, string>();
    private byTrait = new Multimap<string, string>();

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
        this.byPath.add(withLowerDrive(info.uri), info.classFQN);
    }

    unregisterFile(uri: string): ClassInfo[] {
        const removed = this.declaredIn(uri);
        for (const classFQN of this.byPath.get(withLowerDrive(uri))) {
            this.declare(classFQN, this.declaredOutside(classFQN, uri));
        }
        this.byPath.removeAll(withLowerDrive(uri));

        return removed;
    }

    unregisterPath(uri: string): ClassInfo[] {
        const path = withLowerDrive(uri);
        const folder = `${path}${sep}`;
        const files = this.byPath.keys().filter((file) => file === path || file.startsWith(folder));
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
        return this.inOrder(this.byPath.get(withLowerDrive(uri))).filter((info) =>
            isSameFile(info.uri, uri),
        );
    }

    childrenOf(classFQN: string): ClassInfo[] {
        return this.inOrder(this.byParent.get(classFQN));
    }

    usersOf(traitFQN: string): ClassInfo[] {
        return this.inOrder(this.byTrait.get(traitFQN));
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
            this.byParent.add(parentFQN, classFQN);
        }
        for (const traitFQN of traitFQNs) {
            this.byTrait.add(traitFQN, classFQN);
        }
    }

    private unindex({ classFQN, parentFQN, traitFQNs }: ClassInfo): void {
        if (parentFQN) {
            this.byParent.remove(parentFQN, classFQN);
        }
        for (const traitFQN of traitFQNs) {
            this.byTrait.remove(traitFQN, classFQN);
        }
    }

    private inOrder(classFQNs: Iterable<string>): ClassInfo[] {
        return [...new Set(classFQNs)]
            .sort((a, b) => (this.order.get(a) ?? 0) - (this.order.get(b) ?? 0))
            .flatMap((classFQN) => this.get(classFQN) ?? []);
    }
}
