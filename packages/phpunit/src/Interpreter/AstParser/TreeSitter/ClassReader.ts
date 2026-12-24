import type { Node as SyntaxNode } from '@vscode/tree-sitter-wasm';
import type { AstNode, AstNodeLoc, TraitAdaptationNode } from '../AstNode';
import { givesRows } from '../givesRows';
import type { CommentAndAttributeReader } from './CommentAndAttributeReader';
import type { NodeReader, Readers } from './NodeReader';
import { childrenOf, findChild, locationOf, namedChildrenOf, textOf } from './syntaxNode';

export class ClassReader {
    readonly readers: Readers = {
        class_declaration: (node) => this.readClass(node),
        trait_declaration: (node) => this.readClass(node),
        method_declaration: (node) => this.readMethod(node),
    };

    private readonly memberReaders: Readers<AstNode | undefined> = {
        method_declaration: (node) => this.readMethod(node),
        use_declaration: (node) => this.readTraitUse(node),
        const_declaration: (node) => this.readConstant(node),
    };

    constructor(
        private readonly nodes: NodeReader,
        private readonly notes: CommentAndAttributeReader,
    ) {}

    private readClass(node: SyntaxNode): AstNode {
        const body = node.childForFieldName('body');

        return {
            kind: node.type === 'trait_declaration' ? 'trait_declaration' : 'class_declaration',
            name: textOf(node.childForFieldName('name')),
            isAbstract: this.isAbstract(node),
            extendsName: findChild(node, 'base_clause')?.namedChildren[0]?.text,
            body: body
                ? namedChildrenOf(body).flatMap(
                      (member) => this.memberReaders[member.type]?.(member) ?? [],
                  )
                : [],
            leadingComments: this.notes.readComments(node),
            attrGroups: this.notes.readAttributes(node),
            loc: this.locationWithoutNotes(node),
        };
    }

    private readMethod(node: SyntaxNode): AstNode {
        const body = node.childForFieldName('body');

        return {
            kind: 'method_declaration',
            name: textOf(node.childForFieldName('name')),
            visibility: textOf(findChild(node, 'visibility_modifier')),
            isAbstract: this.isAbstract(node),
            body: body ? this.readMethodBody(body) : undefined,
            leadingComments: this.notes.readComments(node),
            attrGroups: this.notes.readAttributes(node),
            loc: this.locationWithoutNotes(node),
        };
    }

    private readMethodBody(body: SyntaxNode): AstNode[] {
        return givesRows(body.text) ? this.nodes.statementsIn(body) : [];
    }

    private isAbstract(node: SyntaxNode): boolean {
        return findChild(node, 'abstract_modifier') !== undefined;
    }

    private locationWithoutNotes(node: SyntaxNode): AstNodeLoc {
        const firstWord = childrenOf(node).find(
            ({ type }) => type !== 'attribute_list' && type !== 'comment',
        );

        return locationOf(node, firstWord);
    }

    private readConstant(node: SyntaxNode): AstNode | undefined {
        const constant = findChild(node, 'const_element');
        if (!constant) {
            return undefined;
        }
        const [firstChild, secondChild] = constant.namedChildren;
        const value = constant.childForFieldName('value') ?? secondChild;

        return {
            kind: 'const_declaration',
            name: textOf(constant.childForFieldName('name') ?? firstChild),
            value: value ? this.nodes.expression(value) : undefined,
            loc: locationOf(node),
        };
    }

    private readTraitUse(node: SyntaxNode): AstNode {
        return {
            kind: 'use_declaration',
            traits: this.namesIn(node),
            adaptations: namedChildrenOf(node)
                .filter((child) => child.type === 'use_list')
                .flatMap(namedChildrenOf)
                .flatMap((child) => this.readTraitRule(child)),
            loc: locationOf(node),
        };
    }

    private readTraitRule(node: SyntaxNode): TraitAdaptationNode[] {
        switch (node.type) {
            case 'use_instead_of_clause':
                return [this.readInsteadOf(node)];
            case 'use_as_clause':
                return [this.readAlias(node)];
            default:
                return [];
        }
    }

    private readInsteadOf(node: SyntaxNode): TraitAdaptationNode {
        const [trait, method] = this.traitMethodIn(node);

        return {
            kind: 'use_instead_of_clause',
            trait: trait?.text,
            method: textOf(method),
            instead: this.namesIn(node),
        };
    }

    private readAlias(node: SyntaxNode): TraitAdaptationNode {
        const [trait, method] = this.traitMethodIn(node);
        const names = namedChildrenOf(node)
            .filter((child) => child.type === 'name')
            .map((child) => child.text);
        const methodName = textOf(method) || (names.shift() ?? '');

        return {
            kind: 'use_as_clause',
            trait: trait?.text,
            method: methodName,
            alias: names.pop(),
            visibility: findChild(node, 'visibility_modifier')?.text,
        };
    }

    private traitMethodIn(node: SyntaxNode) {
        return findChild(node, 'class_constant_access_expression')?.namedChildren ?? [];
    }

    private namesIn(node: SyntaxNode): string[] {
        return namedChildrenOf(node)
            .filter((child) => child.type === 'name' || child.type === 'qualified_name')
            .map((child) => child.text);
    }
}
