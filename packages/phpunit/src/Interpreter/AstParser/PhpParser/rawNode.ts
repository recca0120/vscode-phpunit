import type { AstNodeLoc } from '../AstNode';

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

export const NOWHERE: AstNodeLoc = {
    start: { line: 0, character: 0 },
    end: { line: 0, character: 0 },
};

export function toLocation(loc: RawLocation | undefined): AstNodeLoc | undefined {
    return (
        loc && {
            start: { line: loc.start.line, character: loc.start.column },
            end: { line: loc.end.line, character: loc.end.column },
        }
    );
}
