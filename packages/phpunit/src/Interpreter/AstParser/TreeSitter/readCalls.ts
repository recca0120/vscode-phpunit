import type { Node as SyntaxNode } from '@vscode/tree-sitter-wasm';
import type { AstNode, CallNode } from '../AstNode';
import type { PhpReader, Readers } from './PhpReader';
import { locationOf, namedChildrenOf, textOf } from './syntaxNode';

type Callee = { name: string; arguments?: AstNode[]; chain?: CallNode };

export const callReaders: Readers = {
    function_call_expression: readFunctionCall,
    member_call_expression: readMethodCall,
};

export function readArguments(list: SyntaxNode | null | undefined, php: PhpReader): AstNode[] {
    if (!list) {
        return [];
    }

    return namedChildrenOf(list).flatMap((child) =>
        child.type === 'argument' ? readArgument(child, php) : [php.expression(child)],
    );
}

function readArgument(node: SyntaxNode, php: PhpReader): AstNode[] {
    const children = namedChildrenOf(node);
    const name = node.childForFieldName('name');
    const value = children.find((child) => child !== name && child.type !== 'name');
    if (name?.type === 'name' && value) {
        return [
            {
                kind: 'argument',
                name: name.text,
                value: php.expression(value),
                loc: locationOf(node),
            },
        ];
    }

    return children.slice(0, 1).map((child) => php.expression(child));
}

function readFunctionCall(node: SyntaxNode, php: PhpReader): CallNode {
    const { name, chain } = readCallee(node.childForFieldName('function'), php);

    return {
        kind: 'function_call_expression',
        name,
        arguments: readArguments(node.childForFieldName('arguments'), php),
        chain,
        loc: locationOf(node),
    };
}

function readMethodCall(node: SyntaxNode, php: PhpReader): CallNode {
    const object = node.childForFieldName('object');

    return {
        kind: 'function_call_expression',
        name: textOf(node.childForFieldName('name')),
        arguments: readArguments(node.childForFieldName('arguments'), php),
        chain: readCallBefore(object, php),
        loc: locationOf(node),
    };
}

function readCallBefore(object: SyntaxNode | null, php: PhpReader): CallNode | undefined {
    const callee = readCallee(object, php);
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

function readCallee(node: SyntaxNode | null, php: PhpReader): Callee {
    if (node?.type === 'member_call_expression') {
        const object = node.childForFieldName('object');

        return {
            name: textOf(node.childForFieldName('name')),
            arguments: readArguments(node.childForFieldName('arguments'), php),
            chain: object ? readAsCall(object, php) : undefined,
        };
    }
    if (node?.type === 'function_call_expression') {
        return { name: '', chain: readFunctionCall(node, php) };
    }

    return { name: textOf(node) };
}

function readAsCall(node: SyntaxNode, php: PhpReader): CallNode {
    if (node.type === 'function_call_expression') {
        return readFunctionCall(node, php);
    }
    if (node.type === 'member_call_expression') {
        return readMethodCall(node, php);
    }

    return {
        kind: 'function_call_expression',
        name: node.text,
        arguments: [],
        loc: locationOf(node),
    };
}
