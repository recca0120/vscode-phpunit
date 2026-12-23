export class Placeholders {
    private readonly values = new Map<string, string>();

    constructor(private readonly name: string) {}

    put(value: string): string {
        const existing = [...this.values].find(([, stored]) => stored === value);
        if (existing) {
            return existing[0];
        }

        const placeholder = `__${this.name}_PLACEHOLDER_${this.values.size}__`;
        this.values.set(placeholder, value);

        return placeholder;
    }

    fillIn(text: string, write: (value: string) => string = (value) => value): string {
        return [...this.values].reduce(
            (filled, [placeholder, value]) => filled.split(placeholder).join(write(value)),
            text,
        );
    }
}
