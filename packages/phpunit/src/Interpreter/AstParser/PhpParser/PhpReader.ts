import type { AstNode, AstNodeLoc } from '../AstNode';
import type { RawLocation, RawNode } from './rawNode';
import type { SourceText } from './SourceText';

export interface PhpReader {
    readonly source: SourceText;
    node(raw: RawNode): AstNode | undefined;
    nodesIn(raws: RawNode[] | undefined): AstNode[];
    expression(raw: RawNode): AstNode;
    statement(raw: RawNode): AstNode | undefined;
    statementsIn(body: RawNode): AstNode[];
}

export type ReadNode<T = AstNode> = (raw: RawNode, php: PhpReader) => T;

export type Readers<T = AstNode> = Record<string, ReadNode<T>>;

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
