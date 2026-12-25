import { type TestDefinition, TestType } from '@vscode-phpunit/phpunit';
import type { TestItem } from 'vscode';
import { GROUP_TAG_PREFIX } from './TestHierarchyBuilder';

type Entry = { item: TestItem; definition: TestDefinition };

const addTo = <K, V>(index: Map<K, Set<V>>, key: K, value: V) => {
    const members = index.get(key) ?? new Set<V>();
    index.set(key, members);
    members.add(value);
};

const removeFrom = <K, V>(index: Map<K, Set<V>>, key: K, value: V) => {
    const members = index.get(key);
    members?.delete(value);
    if (members?.size === 0) {
        index.delete(key);
    }
};

const groupsOf = (testItem: TestItem): string[] =>
    (testItem.tags ?? [])
        .filter((tag) => tag.id.startsWith(GROUP_TAG_PREFIX))
        .map((tag) => tag.id.slice(GROUP_TAG_PREFIX.length));

export class TestItemRegistry {
    private entries = new Map<string, Entry>();
    private itemsByGroup = new Map<string, Set<TestItem>>();
    private groupsByItem = new Map<TestItem, Set<string>>();
    private byUri = new Map<string, Set<string>>();
    private idToUris = new Map<string, Set<string>>();

    register(uri: string, testItem: TestItem, testDefinition: TestDefinition): void {
        this.entries.set(testItem.id, { item: testItem, definition: testDefinition });
        addTo(this.byUri, uri, testItem.id);
        addTo(this.idToUris, testItem.id, uri);

        if (testDefinition.type !== TestType.method) {
            return;
        }
        for (const group of groupsOf(testItem)) {
            addTo(this.itemsByGroup, group, testItem);
            addTo(this.groupsByItem, testItem, group);
        }
    }

    unregister(testItem: TestItem): void {
        for (const uri of this.idToUris.get(testItem.id) ?? []) {
            this.byUri.get(uri)?.delete(testItem.id);
        }
        this.idToUris.delete(testItem.id);
        this.deleteById(testItem.id);
    }

    unregisterFile(uri: string): void {
        const ids = this.byUri.get(uri) ?? [];
        this.byUri.delete(uri);
        for (const id of ids) {
            if (!this.idToUris.has(id)) {
                continue;
            }
            removeFrom(this.idToUris, id, uri);
            if (!this.idToUris.has(id)) {
                this.deleteById(id);
            }
        }
    }

    filesOf(id: string): string[] {
        return [...(this.idToUris.get(id) ?? [])];
    }

    entriesIn(uri: string): [TestItem, TestDefinition][] {
        return [...(this.byUri.get(uri) ?? [])].flatMap((id) => {
            const entry = this.entries.get(id);
            return entry ? [[entry.item, entry.definition] as [TestItem, TestDefinition]] : [];
        });
    }

    clear(): void {
        this.entries.clear();
        this.itemsByGroup.clear();
        this.groupsByItem.clear();
        this.byUri.clear();
        this.idToUris.clear();
    }

    entriesOfType(type: TestType): [TestItem, TestDefinition][] {
        return [...this.entries.values()]
            .filter(({ definition }) => definition.type === type)
            .map(({ item, definition }) => [item, definition]);
    }

    definitionOf(id: string): TestDefinition | undefined {
        return this.entries.get(id)?.definition;
    }

    itemOf(id: string): TestItem | undefined {
        return this.entries.get(id)?.item;
    }

    groups(): string[] {
        return [...this.itemsByGroup.keys()].sort();
    }

    itemsInGroup(group: string): TestItem[] {
        return [...(this.itemsByGroup.get(group) ?? [])];
    }

    private deleteById(id: string): void {
        const entry = this.entries.get(id);
        if (!entry) {
            return;
        }
        this.entries.delete(id);
        for (const group of this.groupsByItem.get(entry.item) ?? []) {
            removeFrom(this.itemsByGroup, group, entry.item);
        }
        this.groupsByItem.delete(entry.item);
    }
}
