import type { AstNode } from '../AstNode';
import type { RawNode } from './rawNode';
import type { SourceText } from './SourceText';

export interface NodeReader {
    readonly source: SourceText;
    read(raw: RawNode): AstNode | undefined;
    readAll(raws: RawNode[] | undefined): AstNode[];
    expression(raw: RawNode): AstNode;
    statement(raw: RawNode): AstNode | undefined;
    statementsIn(body: RawNode): AstNode[];
}

export type Readers<T = AstNode> = Record<string, (raw: RawNode) => T>;
