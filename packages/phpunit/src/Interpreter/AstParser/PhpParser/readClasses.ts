import type { AstNode, TraitAdaptationNode } from '../AstNode';
import { NOWHERE, type PhpReader, type Readers, toLocation } from './PhpReader';
import { nameOf, optionalNameOf, type RawNode } from './rawNode';
import { readAttributes, readComments } from './readNotes';

export const classReaders: Readers = {
    class: readClass,
    trait: readClass,
    method: readMethod,
    traituse: readTraitUse,
};

function readClass(raw: RawNode, php: PhpReader): AstNode {
    const members: RawNode[] = raw.body ?? [];

    return {
        kind: raw.kind === 'trait' ? 'trait_declaration' : 'class_declaration',
        name: nameOf(raw.name),
        isAbstract: raw.isAbstract === true,
        extendsName: optionalNameOf(raw.extends),
        body: members.flatMap((member) => readMember(member, php)),
        leadingComments: readComments(raw),
        attrGroups: readAttributes(raw, php),
        loc: toLocation(php.source.withoutAttributes(raw)) ?? NOWHERE,
    };
}

function readMember(raw: RawNode, php: PhpReader): AstNode[] {
    if (raw?.kind !== 'classconstant') {
        return php.nodesIn([raw]);
    }
    const constants: RawNode[] = raw.constants ?? [];
    const loc = toLocation(php.source.withNextSemicolon(raw.loc));

    return constants.map(({ name, value }) => ({
        kind: 'const_declaration',
        name: nameOf(name),
        value: php.node(value),
        loc,
    }));
}

function readMethod(raw: RawNode, php: PhpReader): AstNode {
    return {
        kind: 'method_declaration',
        name: nameOf(raw.name),
        visibility: raw.visibility ?? '',
        isAbstract: raw.isAbstract === true,
        body: raw.body ? php.statementsIn(raw.body) : undefined,
        leadingComments: readComments(raw),
        attrGroups: readAttributes(raw, php),
        loc: toLocation(php.source.withoutAttributes(raw)) ?? NOWHERE,
    };
}

function readTraitUse(raw: RawNode): AstNode {
    const rules: RawNode[] = raw.adaptations ?? [];

    return {
        kind: 'use_declaration',
        traits: (raw.traits ?? []).map(nameOf),
        adaptations: rules.flatMap(readTraitRule),
        loc: toLocation(raw.loc),
    };
}

function readTraitRule(raw: RawNode): TraitAdaptationNode[] {
    const target = { trait: optionalNameOf(raw.trait), method: nameOf(raw.method) };
    switch (raw.kind) {
        case 'traitprecedence':
            return [
                {
                    kind: 'use_instead_of_clause',
                    ...target,
                    instead: (raw.instead ?? []).map(nameOf),
                },
            ];
        case 'traitalias':
            return [
                {
                    kind: 'use_as_clause',
                    ...target,
                    alias: optionalNameOf(raw.as),
                    visibility: raw.visibility || undefined,
                },
            ];
        default:
            return [];
    }
}
