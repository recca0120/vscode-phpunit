import type { Node as SyntaxNode } from '@vscode/tree-sitter-wasm';
import type { AstNode, CallNode } from '../AstNode';
import type { PhpReader, Readers } from './PhpReader';
import { locationOf, namedChildrenOf, textOf } from './syntaxNode';

type Callee = { name: string; arguments?: AstNode[]; chain?: CallNode };

export class CallReader {
    private readonly readers: Readers = {
        function_call_expression: (node) => this.readFunctionCall(node),
        member_call_expression: (node) => this.readMethodCall(node),
    };

    constructor(private readonly php: PhpReader) {}

    read(node: SyntaxNode) {
        return this.readers[node.type]?.(node);
    }

    readArguments(list: SyntaxNode | null | undefined): AstNode[] {
        if (!list) {
            return [];
        }

        return namedChildrenOf(list).flatMap((child) =>
            child.type === 'argument' ? this.readArgument(child) : [this.php.expression(child)],
        );
    }

    private readArgument(node: SyntaxNode): AstNode[] {
        const children = namedChildrenOf(node);
        const name = node.childForFieldName('name');
        const value = children.find((child) => child !== name && child.type !== 'name');
        if (name?.type === 'name' && value) {
            return [
                {
                    kind: 'argument',
                    name: name.text,
                    value: this.php.expression(value),
                    loc: locationOf(node),
                },
            ];
        }

        return children.slice(0, 1).map((child) => this.php.expression(child));
    }

    private readFunctionCall(node: SyntaxNode): CallNode {
        const { name, chain } = this.readCallee(node.childForFieldName('function'));

        return {
            kind: 'function_call_expression',
            name,
            arguments: this.readArguments(node.childForFieldName('arguments')),
            chain,
            loc: locationOf(node),
        };
    }

    private readMethodCall(node: SyntaxNode): CallNode {
        const object = node.childForFieldName('object');

        return {
            kind: 'function_call_expression',
            name: textOf(node.childForFieldName('name')),
            arguments: this.readArguments(node.childForFieldName('arguments')),
            chain: this.readCallBefore(object),
            loc: locationOf(node),
        };
    }

    private readCallBefore(object: SyntaxNode | null): CallNode | undefined {
        const callee = this.readCallee(object);
        if (!object || !callee.name) {
            return callee.chain;
        }

        return {
            kind: 'function_call_expression',
            name: callee.name,
            arguments: callee.arguments ?? [],
            chain: callee.chain,
            loc: locationOf(object),
        };
    }

    private readCallee(node: SyntaxNode | null): Callee {
        if (node?.type === 'member_call_expression') {
            const object = node.childForFieldName('object');

            return {
                name: textOf(node.childForFieldName('name')),
                arguments: this.readArguments(node.childForFieldName('arguments')),
                chain: object ? this.readAsCall(object) : undefined,
            };
        }
        if (node?.type === 'function_call_expression') {
            return { name: '', chain: this.readFunctionCall(node) };
        }

        return { name: textOf(node) };
    }

    private readAsCall(node: SyntaxNode): CallNode {
        if (node.type === 'function_call_expression') {
            return this.readFunctionCall(node);
        }
        if (node.type === 'member_call_expression') {
            return this.readMethodCall(node);
        }

        return {
            kind: 'function_call_expression',
            name: node.text,
            arguments: [],
            loc: locationOf(node),
        };
    }
}
