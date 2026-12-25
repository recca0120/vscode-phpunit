import type {
    AstNode,
    ClassNode,
    ConstDeclarationNode,
    MethodNode,
    TraitUseNode,
} from '../AstParser/AstNode';
import { resolveLabels } from '../Expressions/resolveLabels';
import { AnnotationParser } from '../Metadata/AnnotationParser';
import { AttributeParser } from '../Metadata/AttributeParser';
import type { Metadata } from '../Metadata/Metadata';
import type { MetadataParser } from '../Metadata/MetadataParser';
import { MetadataParserChain } from '../Metadata/MetadataParserChain';
import { toAnnotations } from '../Metadata/toAnnotations';
import type { NamespaceScope } from '../NamespaceScope';
import type {
    ClassDescriptor,
    ConstantDescriptor,
    MethodDescriptor,
    TraitAdaptation,
    TraitUseDescriptor,
} from '../types';

const isClass = (node: AstNode): node is ClassNode =>
    node.kind === 'class_declaration' || node.kind === 'trait_declaration';

export class PhpUnitResolver {
    resolve(scope: NamespaceScope): ClassDescriptor[] {
        const metadata = new MetadataParserChain([
            new AttributeParser((raw) => scope.resolveFQN(raw)),
            new AnnotationParser(),
        ]);

        return scope.nodes
            .filter(isClass)
            .map((node) => this.buildClassDescriptor(node, scope, metadata));
    }

    private buildClassDescriptor(
        node: ClassNode,
        scope: NamespaceScope,
        metadata: MetadataParser,
    ): ClassDescriptor {
        const resolveFQN = (raw: string) => scope.resolveFQN(raw);
        const name = node.name;
        const fqn = scope.name ? `${scope.name}\\${name}` : name;
        const parentFQN = node.extendsName ? resolveFQN(node.extendsName) : undefined;
        const classAnnotations = toAnnotations(metadata.forClass(node));

        const traitUseNodes: TraitUseNode[] = [];
        const constants: ConstantDescriptor[] = [];
        const methodNodes: MethodNode[] = [];

        for (const child of node.body) {
            if (child.kind === 'use_declaration') {
                traitUseNodes.push(child as TraitUseNode);
            } else if (child.kind === 'const_declaration') {
                constants.push({ name: (child as ConstDeclarationNode).name });
            } else if (child.kind === 'method_declaration') {
                methodNodes.push(child as MethodNode);
            }
        }

        const traitUses = collectTraitAdaptations(traitUseNodes, resolveFQN);
        const methods = methodNodes.map((method) =>
            this.buildMethodDescriptor(method, methodNodes, node, metadata),
        );

        return {
            name,
            fqn,
            namespaceRange: scope.range,
            parentFQN,
            isAbstract: node.isAbstract,
            isTrait: node.kind === 'trait_declaration',
            range: node.loc,
            annotations: classAnnotations,
            traitUses,
            constants,
            methods,
        };
    }

    private buildMethodDescriptor(
        method: MethodNode,
        allMethodNodes: MethodNode[],
        owner: ClassNode,
        parser: MetadataParser,
    ): MethodDescriptor {
        const metadata = parser.forMethod(method);
        const annotations = toAnnotations(metadata);
        const labelsOf = (nodes: AstNode[]) => resolveLabels(nodes, owner.body, owner.name);
        const providers = findProviders(metadata, allMethodNodes);
        const isExternal = providers.some((provider) => 'classFQN' in provider);

        return {
            name: method.name,
            visibility: method.visibility ?? '',
            isAbstract: method.isAbstract,
            range: method.loc,
            annotations,
            isTestMethod: isTest(method, metadata),
            dataProviderLabels:
                annotations.dataset ??
                labelsOf(
                    providers.flatMap((provider) => ('node' in provider ? provider.node : [])),
                ),
            ...(isExternal &&
                !annotations.dataset && {
                    dataProviders: providers.map((provider) =>
                        'node' in provider ? { datasets: labelsOf([provider.node]) } : provider,
                    ),
                }),
            datasets: () => labelsOf([method]),
        };
    }
}

type Provider = { node: AstNode } | { classFQN: string; methodName: string };

function findProviders(metadata: Metadata[], methods: MethodNode[]): Provider[] {
    const fromMethods = metadata.flatMap((item): Provider[] => {
        if (item.kind !== 'dataProvider') {
            return [];
        }
        if (item.className) {
            const classFQN = item.className.replace(/^\\/, '');
            return [{ classFQN, methodName: item.methodName }];
        }
        const node = methods.find(({ name }) => name === item.methodName);
        return node ? [{ node }] : [];
    });
    const fromClosures = metadata.flatMap((item) =>
        item.kind === 'dataProviderClosure' ? [{ node: item.closure }] : [],
    );

    return [...fromMethods, ...fromClosures];
}

function isTest(method: MethodNode, metadata: Metadata[]): boolean {
    const visibility = method.visibility ?? '';
    if (visibility !== '' && visibility !== 'public') {
        return false;
    }
    if (method.name.startsWith('test')) {
        return true;
    }
    return metadata.some((item) => item.kind === 'test');
}

function collectTraitAdaptations(
    traitUseNodes: TraitUseNode[],
    resolveFQN: (raw: string) => string,
): TraitUseDescriptor[] {
    const traitMap = new Map<string, TraitAdaptation[]>();

    for (const traitUse of traitUseNodes) {
        for (const name of traitUse.traits) {
            const fqn = resolveFQN(name);
            if (!traitMap.has(fqn)) {
                traitMap.set(fqn, []);
            }
        }

        for (const adapt of traitUse.adaptations) {
            const traitFQN = adapt.trait ? resolveFQN(adapt.trait) : undefined;
            const target = traitMap.get(traitFQN ?? resolveFQN(traitUse.traits[0]));

            if (adapt.kind === 'use_instead_of_clause') {
                target?.push({
                    kind: 'insteadof',
                    trait: traitFQN,
                    method: adapt.method,
                    instead: adapt.instead.map((i) => resolveFQN(i)),
                });
            } else if (adapt.kind === 'use_as_clause') {
                target?.push({
                    kind: 'as',
                    trait: traitFQN,
                    method: adapt.method,
                    alias: adapt.alias,
                    visibility: adapt.visibility,
                });
            }
        }
    }

    return Array.from(traitMap, ([traitFQN, adaptations]) => ({ traitFQN, adaptations }));
}
