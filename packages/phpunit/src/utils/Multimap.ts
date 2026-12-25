export class Multimap<K, V> {
    private readonly members = new Map<K, Set<V>>();

    keys(): K[] {
        return [...this.members.keys()];
    }

    has(key: K): boolean {
        return this.members.has(key);
    }

    get(key: K): V[] {
        return [...(this.members.get(key) ?? [])];
    }

    add(key: K, value: V): void {
        const values = this.members.get(key) ?? new Set<V>();
        this.members.set(key, values.add(value));
    }

    remove(key: K, value: V): void {
        const values = this.members.get(key);
        values?.delete(value);
        if (values?.size === 0) {
            this.members.delete(key);
        }
    }

    removeAll(key: K): void {
        this.members.delete(key);
    }

    clear(): void {
        this.members.clear();
    }
}
