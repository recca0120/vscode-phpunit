import type { AstNode, NamespaceNode, UseGroupNode } from './AstParser/AstNode';
import { getAstChildren } from './AstParser/AstNode';
import type { Range } from './types';

export class NamespaceScope {
    private readonly imports: Map<string, string>;

    constructor(
        readonly nodes: AstNode[],
        readonly name?: string,
        readonly range?: Range,
    ) {
        this.imports = new Map(
            nodes
                .filter((node): node is UseGroupNode => node.kind === 'namespace_use_declaration')
                .flatMap(({ items }) => items)
                .map(({ name, alias }) => [alias ?? name.split('\\').pop() ?? name, name]),
        );
    }

    static allIn(ast: AstNode): NamespaceScope[] {
        const nodes = getAstChildren(ast);
        const namespaces = nodes.filter(
            (node): node is NamespaceNode => node.kind === 'namespace_definition',
        );
        if (namespaces.length === 0) {
            return [new NamespaceScope(nodes)];
        }

        return namespaces.map(({ children, name, loc }) => new NamespaceScope(children, name, loc));
    }

    resolveFQN(raw: string): string {
        if (raw.startsWith('\\')) {
            return raw.substring(1);
        }

        const [firstPart, ...others] = raw.split('\\');
        const imported = this.imports.get(firstPart);
        if (imported) {
            return [imported, ...others].join('\\');
        }

        return this.name ? `${this.name}\\${raw}` : raw;
    }
}
