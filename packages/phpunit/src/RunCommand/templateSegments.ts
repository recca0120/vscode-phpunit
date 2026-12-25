const SEGMENTS = /"(?:[^"\\]|\\.)*"|'[^']*'|(?:[^"'\\]|\\.)+|./gs;

export type Quote = '"' | "'" | '';

export const VARIABLE = /\$\{[^}]+\}/g;

export const splitSegments = (template: string): string[] => template.match(SEGMENTS) ?? [];

export function quoteOf(segment: string): Quote {
    const [first] = segment;

    return segment.length > 1 && (first === '"' || first === "'") ? first : '';
}
