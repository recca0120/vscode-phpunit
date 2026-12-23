import type { AstNode } from '../AstNode';

// biome-ignore lint/suspicious/noExplicitAny: Raw php-parser AST nodes are untyped
export type RawNode = any;

export type RawPosition = { line: number; column: number; offset: number };

export type RawLocation = { start: RawPosition; end: RawPosition; source?: string | null };

export const nameOf = (raw: RawNode): string => {
    if (typeof raw === 'string') {
        return raw;
    }
    return raw?.name ? nameOf(raw.name) : '';
};

export const optionalNameOf = (raw: RawNode): string | undefined => (raw ? nameOf(raw) : undefined);

export const zero = (): AstNode => ({ kind: 'number', value: 0 });

export const emptyString = (): AstNode => ({ kind: 'string', value: '' });
