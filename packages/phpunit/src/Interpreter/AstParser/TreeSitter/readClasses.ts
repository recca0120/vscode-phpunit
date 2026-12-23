import type { Node as SyntaxNode } from '@vscode/tree-sitter-wasm';
import type { AstNode, AstNodeLoc, TraitAdaptationNode } from '../AstNode';
import type { PhpReader, Readers } from './PhpReader';
import { readAttributes, readComments } from './readNotes';
import { childrenOf, findChild, locationOf, namedChildrenOf, textOf } from './syntaxNode';

export const classReaders: Readers = {
    class_declaration: readClass,
    trait_declaration: readClass,
    method_declaration: readMethod,
};

const memberReaders: Readers<AstNode | undefined> = {
    method_declaration: readMethod,
    use_declaration: readTraitUse,
    const_declaration: readConstant,
};

function readClass(node: SyntaxNode, php: PhpReader): AstNode {
    const body = node.childForFieldName('body');

    return {
        kind: node.type === 'trait_declaration' ? 'trait_declaration' : 'class_declaration',
        name: textOf(node.childForFieldName('name')),
        isAbstract: isAbstract(node),
        extendsName: findChild(node, 'base_clause')?.namedChildren[0]?.text,
        body: body
            ? namedChildrenOf(body).flatMap(
                  (member) => memberReaders[member.type]?.(member, php) ?? [],
              )
            : [],
        leadingComments: readComments(node),
        attrGroups: readAttributes(node, php),
        loc: locationWithoutNotes(node),
    };
}

function readMethod(node: SyntaxNode, php: PhpReader): AstNode {
    const body = node.childForFieldName('body');

    return {
        kind: 'method_declaration',
        name: textOf(node.childForFieldName('name')),
        visibility: textOf(findChild(node, 'visibility_modifier')),
        isAbstract: isAbstract(node),
        body: body ? php.statementsIn(body) : undefined,
        leadingComments: readComments(node),
        attrGroups: readAttributes(node, php),
        loc: locationWithoutNotes(node),
    };
}

function isAbstract(node: SyntaxNode): boolean {
    return findChild(node, 'abstract_modifier') !== undefined;
}

function locationWithoutNotes(node: SyntaxNode): AstNodeLoc {
    const firstWord = childrenOf(node).find(
        ({ type }) => type !== 'attribute_list' && type !== 'comment',
    );

    return locationOf(node, firstWord);
}

function readConstant(node: SyntaxNode, php: PhpReader): AstNode | undefined {
    const constant = findChild(node, 'const_element');
    if (!constant) {
        return undefined;
    }
    const [firstChild, secondChild] = constant.namedChildren;
    const value = constant.childForFieldName('value') ?? secondChild;

    return {
        kind: 'const_declaration',
        name: textOf(constant.childForFieldName('name') ?? firstChild),
        value: value ? php.expression(value) : undefined,
        loc: locationOf(node),
    };
}

function readTraitUse(node: SyntaxNode): AstNode {
    return {
        kind: 'use_declaration',
        traits: namesIn(node),
        adaptations: namedChildrenOf(node)
            .filter((child) => child.type === 'use_list')
            .flatMap(namedChildrenOf)
            .flatMap(readTraitRule),
        loc: locationOf(node),
    };
}

function readTraitRule(node: SyntaxNode): TraitAdaptationNode[] {
    switch (node.type) {
        case 'use_instead_of_clause':
            return [readInsteadOf(node)];
        case 'use_as_clause':
            return [readAlias(node)];
        default:
            return [];
    }
}

function readInsteadOf(node: SyntaxNode): TraitAdaptationNode {
    const [trait, method] = traitMethodIn(node);

    return {
        kind: 'use_instead_of_clause',
        trait: trait?.text,
        method: textOf(method),
        instead: namesIn(node),
    };
}

function readAlias(node: SyntaxNode): TraitAdaptationNode {
    const [trait, method] = traitMethodIn(node);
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

function traitMethodIn(node: SyntaxNode) {
    return findChild(node, 'class_constant_access_expression')?.namedChildren ?? [];
}

function namesIn(node: SyntaxNode): string[] {
    return namedChildrenOf(node)
        .filter((child) => child.type === 'name' || child.type === 'qualified_name')
        .map((child) => child.text);
}
