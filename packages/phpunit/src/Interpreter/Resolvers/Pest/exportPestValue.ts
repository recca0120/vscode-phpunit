const MAX_ITEMS = 3;

type PhpArray = Map<string, unknown> | unknown[];

export function exportPestValue(value: unknown): string | undefined {
    const text = isPhpArray(value) ? exportItems(value) : exportScalar(value);

    return text === undefined ? undefined : `(${text})`;
}

function isPhpArray(value: unknown): value is PhpArray {
    return value instanceof Map || Array.isArray(value);
}

function exportItems(array: PhpArray): string | undefined {
    const items = [...array.values()];
    const texts = items.slice(0, MAX_ITEMS).map(exportItem);
    if (texts.includes(undefined)) {
        return undefined;
    }

    return [...texts, ...(items.length > MAX_ITEMS ? ['…'] : [])].join(', ');
}

function exportItem(item: unknown): string | undefined {
    if (!isPhpArray(item)) {
        return exportScalar(item);
    }
    const text = exportItems(item);

    return text === undefined ? undefined : `[${text}]`;
}

function exportScalar(value: unknown): string | undefined {
    if (value === null) {
        return 'null';
    }
    switch (typeof value) {
        case 'string':
            return `'${value}'`;
        case 'number':
        case 'boolean':
            return String(value);
        default:
            return undefined;
    }
}
