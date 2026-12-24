import type { Node as SyntaxNode } from '@vscode/tree-sitter-wasm';
import type { AstNode } from '../AstNode';
import { CallReader } from './CallReader';
import { ClassReader } from './ClassReader';
import { CommentAndAttributeReader } from './CommentAndAttributeReader';
import { DeclarationReader } from './DeclarationReader';
import { ExpressionReader } from './ExpressionReader';
import type { NodeReader, Readers } from './NodeReader';
import { StatementReader } from './StatementReader';
import { StringReader } from './StringReader';
import { namedChildrenOf, unsupported } from './syntaxNode';

export class TreeSitterAdapter implements NodeReader {
    private readonly strings = new StringReader(this);
    private readonly calls = new CallReader(this);
    private readonly expressions = new ExpressionReader(this);
    private readonly statements = new StatementReader(this, this.expressions);
    private readonly classes = new ClassReader(this, new CommentAndAttributeReader(this.calls));
    private readonly declarations = new DeclarationReader(this);

    private readonly expressionReaders: Readers = {
        ...this.expressions.readers,
        ...this.strings.readers,
        ...this.calls.readers,
    };
    private readonly declarationReaders: Readers<AstNode | undefined> = {
        ...this.declarations.readers,
        ...this.classes.readers,
        function_call_expression: this.calls.readers.function_call_expression,
    };

    adapt(root: SyntaxNode): AstNode {
        return this.declarations.readProgram(root);
    }

    expression(node: SyntaxNode): AstNode {
        return this.expressionReaders[node.type]?.(node) ?? unsupported(node);
    }

    statement(node: SyntaxNode): AstNode | undefined {
        return this.statements.readers[node.type]?.(node);
    }

    statementsIn(body: SyntaxNode | null): AstNode[] {
        return body ? namedChildrenOf(body).flatMap((child) => this.statement(child) ?? []) : [];
    }

    declaration(node: SyntaxNode): AstNode | undefined {
        return this.declarationReaders[node.type]?.(node);
    }

    declarationsIn(body: SyntaxNode | null): AstNode[] {
        return body ? namedChildrenOf(body).flatMap((child) => this.declaration(child) ?? []) : [];
    }
}
