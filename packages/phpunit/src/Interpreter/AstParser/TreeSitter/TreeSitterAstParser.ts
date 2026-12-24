import type { AstNode } from '../AstNode';
import type { AstParser } from '../AstParser';
import { TreeSitterAdapter } from './TreeSitterAdapter';
import { isTreeSitterReady, parsePhp } from './TreeSitterParser';

export class TreeSitterAstParser implements AstParser {
    private readonly adapter = new TreeSitterAdapter();

    parse(code: string, _file: string): AstNode | undefined {
        if (!isTreeSitterReady()) {
            return undefined;
        }

        let tree: ReturnType<typeof parsePhp> | undefined;
        try {
            tree = parsePhp(code);
            return this.adapter.adapt(tree.rootNode);
        } catch {
            return undefined;
        } finally {
            tree?.delete();
        }
    }
}
