import type { AstNode, CallNode } from '../AstParser/AstNode';
import type { NamespaceScope } from '../NamespaceScope';
import type { PestCallDescriptor } from '../types';
import { PestCallReader } from './Pest/PestCallReader';

const callIn = (node: AstNode): CallNode[] =>
    node.kind === 'expression_statement' && node.expression.kind === 'function_call_expression'
        ? [node.expression]
        : [];

export class PestResolver {
    resolve(scope: NamespaceScope): PestCallDescriptor[] {
        const reader = new PestCallReader((name) => scope.resolveFQN(name));

        return scope.nodes.flatMap(callIn).flatMap((call) => reader.read(call));
    }
}
