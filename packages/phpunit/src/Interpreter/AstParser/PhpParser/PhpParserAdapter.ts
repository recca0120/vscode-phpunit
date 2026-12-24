import type { AstNode } from '../AstNode';
import { CallReader } from './CallReader';
import { ClassReader } from './ClassReader';
import { CommentAndAttributeReader } from './CommentAndAttributeReader';
import { DeclarationReader } from './DeclarationReader';
import { ExpressionReader } from './ExpressionReader';
import type { NodeReader, Readers } from './NodeReader';
import type { RawNode } from './rawNode';
import { toLocation } from './rawNode';
import { SourceText } from './SourceText';
import { StatementReader } from './StatementReader';
import { StringReader } from './StringReader';

export class PhpParserAdapter implements NodeReader {
    readonly source: SourceText;
    private readonly strings = new StringReader(this);
    private readonly calls = new CallReader(this);
    private readonly expressions = new ExpressionReader(this);
    private readonly statements = new StatementReader(this);
    private readonly classes = new ClassReader(this, new CommentAndAttributeReader(this));
    private readonly declarations = new DeclarationReader(this);

    private readonly readers: Readers<AstNode | undefined> = {
        ...this.expressions.readers,
        ...this.strings.readers,
        ...this.calls.readers,
        ...this.declarations.readers,
        ...this.classes.readers,
    };

    constructor(private readonly root: RawNode) {
        this.source = new SourceText(root.loc?.source ?? '');
    }

    adapt(): AstNode {
        return this.declarations.readProgram(this.root);
    }

    read(raw: RawNode): AstNode | undefined {
        return this.readers[raw?.kind]?.(raw);
    }

    readAll(raws: RawNode[] | undefined): AstNode[] {
        return (raws ?? []).flatMap((raw) => this.read(raw) ?? []);
    }

    expression(raw: RawNode): AstNode {
        return this.read(raw) ?? { kind: 'unsupported_expression', loc: toLocation(raw?.loc) };
    }

    statement(raw: RawNode): AstNode | undefined {
        return this.statements.readers[raw?.kind]?.(raw);
    }

    statementsIn(body: RawNode): AstNode[] {
        const children: RawNode[] = body?.children ?? [];

        return children.flatMap((child) => this.statement(child) ?? []);
    }
}
