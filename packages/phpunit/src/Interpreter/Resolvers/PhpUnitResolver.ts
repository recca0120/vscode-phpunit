import type {
    AstNode,
    ClassNode,
    ConstDeclarationNode,
    MethodNode,
    TraitUseNode,
} from '../AstParser/AstNode';
import { resolveLabels } from '../Expressions/resolveLabels';
import type { Interpreter } from '../Interpreter';
import { AnnotationParser } from '../Metadata/AnnotationParser';
import { AttributeParser } from '../Metadata/AttributeParser';
import type { Metadata } from '../Metadata/Metadata';
import type { MetadataParser } from '../Metadata/MetadataParser';
import { MetadataParserChain } from '../Metadata/MetadataParserChain';
import { toAnnotations } from '../Metadata/toAnnotations';
import type {
    ClassDescriptor,
    ConstantDescriptor,
    FileInfo,
    MethodDescriptor,
    Resolver,
    TraitAdaptation,
    TraitUseDescriptor,
} from '../types';
import { ClassVisitor } from '../Visitors/ClassVisitor';
import type { NamespaceScope } from '../Visitors/NamespaceVisitor';
import { FQNResolver } from './FQNResolver';

export class PhpUnitResolver implements Resolver {
    private _classes: ClassDescriptor[] = [];
    private ns!: FQNResolver;
    private metadata!: MetadataParser;

    get classes(): ClassDescriptor[] {
        return this._classes;
    }

    reset(): void {
        this._classes = [];
    }

    resolve(interpreter: Interpreter): void {
        this.ns = interpreter.getResolver(FQNResolver);
        const visitor = interpreter.getVisitor(ClassVisitor);
        this._classes = visitor.nodes.map((node) =>
            this.buildClassDescriptor(node, visitor.scopeOf(node)),
        );
    }

    contribute(result: Partial<FileInfo>): void {
        result.classes = this._classes;
    }

    private buildClassDescriptor(node: ClassNode, scope?: NamespaceScope): ClassDescriptor {
        const resolveFQN = (raw: string) => this.ns.resolveFQN(raw, scope);
        this.metadata = new MetadataParserChain([
            new AttributeParser(resolveFQN),
            new AnnotationParser(),
        ]);
        const name = node.name;
        const namespace = scope?.name;
        const fqn = namespace ? `${namespace}\\${name}` : name;
        const parentFQN = node.extendsName ? resolveFQN(node.extendsName) : undefined;
        const classAnnotations = toAnnotations(this.metadata.forClass(node));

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
            this.buildMethodDescriptor(method, methodNodes, node.body, name),
        );

        return {
            name,
            fqn,
            namespaceRange: scope?.range,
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
        classBody: AstNode[],
        className: string,
    ): MethodDescriptor {
        const metadata = this.metadata.forMethod(method);
        const methodAnnotations = toAnnotations(metadata);

        return {
            name: method.name,
            visibility: method.visibility ?? '',
            isAbstract: method.isAbstract,
            range: method.loc,
            annotations: methodAnnotations,
            isTestMethod: isTest(method, metadata),
            dataProviderLabels:
                (methodAnnotations.dataset as string[]) ??
                resolveLabels(
                    ((methodAnnotations.dataProvider as string[]) ?? []).flatMap(
                        (name) => allMethodNodes.find((m) => m.name === name) ?? [],
                    ),
                    classBody,
                    className,
                ),
        };
    }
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
    traitUses: TraitUseNode[],
    resolveFQN: (raw: string) => string,
): TraitUseDescriptor[] {
    const rulesOf = new Map<string, TraitAdaptation[]>();
    for (const { traits, adaptations } of traitUses) {
        const traitFQNs = traits.map(resolveFQN);
        for (const fqn of traitFQNs) {
            rulesOf.set(fqn, rulesOf.get(fqn) ?? []);
        }
        for (const adaptation of adaptations) {
            const rule = toTraitAdaptation(adaptation, resolveFQN);
            rulesOf.get(rule.trait ?? traitFQNs[0])?.push(rule);
        }
    }

    return Array.from(rulesOf, ([traitFQN, adaptations]) => ({ traitFQN, adaptations }));
}

function toTraitAdaptation(
    adaptation: TraitUseNode['adaptations'][number],
    resolveFQN: (raw: string) => string,
): TraitAdaptation {
    const { method } = adaptation;
    const trait = adaptation.trait ? resolveFQN(adaptation.trait) : undefined;
    if (adaptation.kind === 'use_instead_of_clause') {
        return { kind: 'insteadof', trait, method, instead: adaptation.instead.map(resolveFQN) };
    }

    return {
        kind: 'as',
        trait,
        method,
        alias: adaptation.alias,
        visibility: adaptation.visibility,
    };
}
