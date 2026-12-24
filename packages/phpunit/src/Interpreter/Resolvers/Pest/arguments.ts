import type { AstNode } from '../../AstParser/AstNode';

export function unwrapArgument(node: AstNode | undefined): AstNode | undefined {
    return node?.kind === 'argument' ? node.value : node;
}

export function closureBodyOf(argument: AstNode | undefined): AstNode | undefined {
    const closure = unwrapArgument(argument);

    return closure?.kind === 'anonymous_function' || closure?.kind === 'arrow_function'
        ? closure.body
        : undefined;
}
