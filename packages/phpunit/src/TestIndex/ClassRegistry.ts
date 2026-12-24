import { sep } from 'node:path';
import type { ClassInfo } from '../TestParser/ClassInfo';

const withLowerDrive = (path: string) => path.replace(/^[A-Z]:/, (drive) => drive.toLowerCase());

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
    private registry = new Map<string, ClassInfo>();
    private order = new Map<string, number>();
    private nextOrder = 0;
    private byPath = new Map<string, Set<string>>();
    private byParent = new Map<string, Set<string>>();
    private byTrait = new Map<string, Set<string>>();

    clear(): void {
        this.registry.clear();
        this.order.clear();
        this.byPath.clear();
        this.byParent.clear();
        this.byTrait.clear();
    }

    register(info: ClassInfo): void {
        const previous = this.registry.get(info.classFQN);
        if (previous) {
            this.unindex(previous);
        } else {
            this.order.set(info.classFQN, this.nextOrder++);
        }
        this.registry.set(info.classFQN, info);
        this.index(info);
    }

    unregisterFile(uri: string): ClassInfo[] {
        const removed = this.declaredIn(uri);
        for (const info of removed) {
            this.unindex(info);
            this.registry.delete(info.classFQN);
            this.order.delete(info.classFQN);
        }

        return removed;
    }

    unregisterPath(uri: string): ClassInfo[] {
        const path = withLowerDrive(uri);
        const folder = `${path}${sep}`;
        const files = [...this.byPath.keys()].filter(
            (file) => file === path || file.startsWith(folder),
        );
        const removed = this.inOrder(files.flatMap((file) => [...(this.byPath.get(file) ?? [])]));
        for (const file of files) {
            this.unregisterFile(file);
        }

        return removed;
    }

    get(classFQN: string): ClassInfo | undefined {
        return this.registry.get(classFQN);
    }

    declaredIn(uri: string): ClassInfo[] {
        return this.inOrder(this.byPath.get(withLowerDrive(uri)) ?? []);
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

    private index(info: ClassInfo): void {
        addTo(this.byPath, withLowerDrive(info.uri), info.classFQN);
        if (info.parentFQN) {
            addTo(this.byParent, info.parentFQN, info.classFQN);
        }
        for (const traitFQN of info.traitFQNs) {
            addTo(this.byTrait, traitFQN, info.classFQN);
        }
    }

    private unindex(info: ClassInfo): void {
        removeFrom(this.byPath, withLowerDrive(info.uri), info.classFQN);
        if (info.parentFQN) {
            removeFrom(this.byParent, info.parentFQN, info.classFQN);
        }
        for (const traitFQN of info.traitFQNs) {
            removeFrom(this.byTrait, traitFQN, info.classFQN);
        }
    }

    private inOrder(classFQNs: Iterable<string>): ClassInfo[] {
        return [...new Set(classFQNs)]
            .sort((a, b) => (this.order.get(a) ?? 0) - (this.order.get(b) ?? 0))
            .flatMap((classFQN) => {
                const info = this.registry.get(classFQN);
                return info ? [info] : [];
            });
    }
}
