import type { ClassNode, MethodNode } from '../AstParser/AstNode';
import type { Metadata } from './Metadata';

export interface MetadataParser {
    parse(node: ClassNode | MethodNode): Metadata[];
}
