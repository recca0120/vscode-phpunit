import type { ArrayCreationNode, ArrayEntryNode, AstNode } from '../../AstParser/AstNode';
import type { Context, Expression } from '../Expression';

type Item = { key?: string; value: unknown };

class ArrayCreationExpression implements Expression<Map<string, unknown>> {
    supports(node: AstNode): boolean {
        return node.kind === 'array_creation_expression';
    }

    resolve(node: AstNode, context: Context): Map<string, unknown> | undefined {
        const array = new Map<string, unknown>();
        let nextIndex = 0;
        for (const entry of (node as ArrayCreationNode).entries) {
            const items = entry.unpack ? unpack(entry, context) : readItem(entry, context);
            if (!items) {
                return undefined;
            }
            for (const { key, value } of items) {
                array.set(key ?? String(nextIndex++), value);
            }
        }

        return array;
    }
}

function unpack({ value }: ArrayEntryNode, context: Context): Item[] | undefined {
    const unpacked = context.resolve(value);
    if (!(unpacked instanceof Map)) {
        return undefined;
    }

    return Array.from(unpacked, ([key, item]) => ({
        key: /^\d+$/.test(key) ? undefined : key,
        value: item,
    }));
}

function readItem(entry: ArrayEntryNode, context: Context): Item[] | undefined {
    const key = entry.key && context.resolve(entry.key);
    if (entry.key && key === undefined) {
        return undefined;
    }

    return [
        {
            key: key === undefined ? undefined : castKey(key),
            value: entry.value && context.resolve(entry.value),
        },
    ];
}

function castKey(key: unknown): string {
    if (key === null) {
        return '';
    }
    if (typeof key === 'boolean') {
        return key ? '1' : '0';
    }
    return String(key);
}

export const arrayCreationExpression = new ArrayCreationExpression();
