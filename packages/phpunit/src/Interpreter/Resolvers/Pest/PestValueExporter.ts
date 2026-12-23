const MAX_ITEMS = 3;

type PhpArray = Map<string, unknown> | unknown[];

export class PestValueExporter {
    export(value: unknown): string | undefined {
        const text = this.isPhpArray(value) ? this.exportItems(value) : this.exportScalar(value);

        return text === undefined ? undefined : `(${text})`;
    }

    private isPhpArray(value: unknown): value is PhpArray {
        return value instanceof Map || Array.isArray(value);
    }

    private exportItems(array: PhpArray): string | undefined {
        const items = [...array.values()];
        const texts = items.slice(0, MAX_ITEMS).map((item) => this.exportItem(item));
        if (texts.includes(undefined)) {
            return undefined;
        }

        return [...texts, ...(items.length > MAX_ITEMS ? ['…'] : [])].join(', ');
    }

    private exportItem(item: unknown): string | undefined {
        if (!this.isPhpArray(item)) {
            return this.exportScalar(item);
        }
        const text = this.exportItems(item);

        return text === undefined ? undefined : `[${text}]`;
    }

    private exportScalar(value: unknown): string | undefined {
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
}
