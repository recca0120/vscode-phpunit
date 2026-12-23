import type { AstNode } from '../AstNode';
import { type PhpReader, type Readers, toLocation } from './PhpReader';
import type { RawNode } from './rawNode';
import { callReaders } from './readCalls';
import { declarationReaders, readProgram } from './readDeclarations';
import { expressionReaders } from './readExpressions';
import { statementReaders } from './readStatements';
import { stringReaders } from './readStrings';
import { SourceText } from './SourceText';

const nodeReaders: Readers<AstNode | undefined> = {
    ...declarationReaders,
    ...expressionReaders,
    ...stringReaders,
    ...callReaders,
};

export function adapt(raw: RawNode): AstNode {
    return readProgram(raw, createReader(new SourceText(raw.loc?.source ?? '')));
}

function createReader(source: SourceText): PhpReader {
    const php: PhpReader = {
        source,
        node: (raw) => nodeReaders[raw?.kind]?.(raw, php),
        nodesIn: (raws) => (raws ?? []).flatMap((raw) => php.node(raw) ?? []),
        expression: (raw) =>
            php.node(raw) ?? { kind: 'unsupported_expression', loc: toLocation(raw?.loc) },
        statement: (raw) => statementReaders[raw?.kind]?.(raw, php),
        statementsIn: (body) =>
            (body?.children ?? []).flatMap((child: RawNode) => php.statement(child) ?? []),
    };

    return php;
}
