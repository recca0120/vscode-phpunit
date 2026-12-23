import type { Node as SyntaxNode } from '@vscode/tree-sitter-wasm';
import type { AstNode } from '../AstNode';
import { CallReader } from './CallReader';
import { ClassReader } from './ClassReader';
import { DeclarationReader } from './DeclarationReader';
import { ExpressionReader } from './ExpressionReader';
import { NoteReader } from './NoteReader';
import type { PhpReader } from './PhpReader';
import { StatementReader } from './StatementReader';
import { StringReader } from './StringReader';
import { namedChildrenOf, unsupported } from './syntaxNode';

export class TreeSitterAdapter implements PhpReader {
    private readonly strings = new StringReader();
    private readonly calls = new CallReader(this);
    private readonly expressions = new ExpressionReader(this);
    private readonly statements = new StatementReader(this, this.expressions);
    private readonly classes = new ClassReader(this, new NoteReader(this.calls));
    private readonly declarations = new DeclarationReader(this);

    adapt(root: SyntaxNode): AstNode {
        return this.declarations.readProgram(root);
    }

    expression(node: SyntaxNode): AstNode {
        return (
            this.expressions.read(node) ??
            this.strings.read(node) ??
            this.calls.read(node) ??
            unsupported(node)
        );
    }

    statement(node: SyntaxNode): AstNode | undefined {
        return this.statements.read(node);
    }

    statementsIn(body: SyntaxNode | null): AstNode[] {
        return body ? namedChildrenOf(body).flatMap((child) => this.statement(child) ?? []) : [];
    }

    declaration(node: SyntaxNode): AstNode | undefined {
        if (node.type === 'function_call_expression') {
            return this.calls.read(node);
        }

        return this.declarations.read(node) ?? this.classes.read(node);
    }

    declarationsIn(body: SyntaxNode | null): AstNode[] {
        return body ? namedChildrenOf(body).flatMap((child) => this.declaration(child) ?? []) : [];
    }
}
