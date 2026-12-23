import { TestType } from '@vscode-phpunit/phpunit';
import type { Position, TestItem, TestRunRequest } from 'vscode';
import type { URI } from 'vscode-uri';
import type { TestItemRegistry } from './TestItemRegistry';

export class TestItemFinder {
    constructor(private readonly registry: TestItemRegistry) {}

    inFile(uri: URI): TestItem[] {
        return this.registry
            .entriesIn(uri.toString())
            .filter(([, definition]) => definition.type === TestType.class)
            .map(([item]) => item);
    }

    at(uri: URI, position: Position): TestItem[] {
        const closest = this.registry
            .entriesIn(uri.toString())
            .filter(([, { type }]) => type === TestType.describe || type === TestType.method)
            .map(([item]) => item)
            .filter((item) => this.contains(item, position))
            .sort((a, b) => this.firstLineOf(b) - this.firstLineOf(a))
            .slice(0, 1);

        return closest.length > 0 ? closest : this.inFile(uri);
    }

    of(request?: TestRunRequest): TestItem[] | undefined {
        const items = (request?.include ?? []).flatMap(({ id }) => this.registry.itemOf(id) ?? []);

        return items.length > 0 ? items : undefined;
    }

    private contains({ range }: TestItem, { line }: Position): boolean {
        return range !== undefined && range.start.line <= line && line <= range.end.line;
    }

    private firstLineOf({ range }: TestItem): number {
        return range?.start.line ?? 0;
    }
}
