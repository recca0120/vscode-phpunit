import type { AstNode, TraitAdaptationNode } from '../AstNode';
import type { NoteReader } from './NoteReader';
import { NOWHERE, type PhpReader, type Readers, toLocation } from './PhpReader';
import { nameOf, optionalNameOf, type RawNode } from './rawNode';

export class ClassReader {
    private readonly readers: Readers = {
        class: (raw) => this.readClass(raw),
        trait: (raw) => this.readClass(raw),
        method: (raw) => this.readMethod(raw),
        traituse: (raw) => this.readTraitUse(raw),
    };

    constructor(
        private readonly php: PhpReader,
        private readonly notes: NoteReader,
    ) {}

    read(raw: RawNode) {
        return this.readers[raw.kind]?.(raw);
    }

    private readClass(raw: RawNode): AstNode {
        const members: RawNode[] = raw.body ?? [];

        return {
            kind: raw.kind === 'trait' ? 'trait_declaration' : 'class_declaration',
            name: nameOf(raw.name),
            isAbstract: raw.isAbstract === true,
            extendsName: optionalNameOf(raw.extends),
            body: members.flatMap((member) => this.readMember(member)),
            leadingComments: this.notes.readComments(raw),
            attrGroups: this.notes.readAttributes(raw),
            loc: toLocation(this.php.source.withoutAttributes(raw)) ?? NOWHERE,
        };
    }

    private readMember(raw: RawNode): AstNode[] {
        if (raw?.kind !== 'classconstant') {
            return this.php.nodesIn([raw]);
        }
        const constants: RawNode[] = raw.constants ?? [];
        const loc = toLocation(this.php.source.withNextSemicolon(raw.loc));

        return constants.map(({ name, value }) => ({
            kind: 'const_declaration',
            name: nameOf(name),
            value: this.php.node(value),
            loc,
        }));
    }

    private readMethod(raw: RawNode): AstNode {
        return {
            kind: 'method_declaration',
            name: nameOf(raw.name),
            visibility: raw.visibility ?? '',
            isAbstract: raw.isAbstract === true,
            body: raw.body ? this.php.statementsIn(raw.body) : undefined,
            leadingComments: this.notes.readComments(raw),
            attrGroups: this.notes.readAttributes(raw),
            loc: toLocation(this.php.source.withoutAttributes(raw)) ?? NOWHERE,
        };
    }

    private readTraitUse(raw: RawNode): AstNode {
        const rules: RawNode[] = raw.adaptations ?? [];

        return {
            kind: 'use_declaration',
            traits: (raw.traits ?? []).map(nameOf),
            adaptations: rules.flatMap((child) => this.readTraitRule(child)),
            loc: toLocation(raw.loc),
        };
    }

    private readTraitRule(raw: RawNode): TraitAdaptationNode[] {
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
}
