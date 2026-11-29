import type { AstNode } from '../AstNode';
import type { AstParser } from '../AstParser';
import { adapt } from './TreeSitterAdapter';
import { isTreeSitterReady, parsePhp } from './TreeSitterParser';

export class TreeSitterAstParser implements AstParser {
    parse(code: string, _file: string): AstNode | undefined {
        if (!isTreeSitterReady()) {
            return undefined;
        }

        let tree: ReturnType<typeof parsePhp> | undefined;
        try {
            tree = parsePhp(code);
            return adapt(tree.rootNode) as AstNode;
        } catch {
            return undefined;
        } finally {
            tree?.delete();
        }
    }
}
