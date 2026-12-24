import { join, normalize, relative } from 'node:path';
import { minimatch } from 'minimatch';
import { URI } from 'vscode-uri';
import { toPosixPath } from '../utils';
import type { TestSuite } from './PHPUnitXML';

export class TestGlobPattern {
    private readonly relativePath: string;

    constructor(
        private root: string,
        private testPath: string,
        private items: string[] = [],
    ) {
        this.relativePath = TestGlobPattern.normalizePath(relative(this.root, this.testPath));
    }

    private static normalizePath(...paths: string[]) {
        return normalize(paths.join('/')).replace(/\\|\/+/g, '/');
    }

    add(item: TestSuite, extension: string = '') {
        const args = [this.relativePath, item.value];
        if (item.tag !== 'file') {
            args.push(`**/*${extension}`);
        }

        this.items.push(TestGlobPattern.normalizePath(...args));
    }

    matches(path: string): boolean {
        const file = toPosixPath(relative(this.root, path));

        return this.items.some((item) => minimatch(file, item, { dot: true, nocase: true }));
    }

    toRelativePattern() {
        const hasWildcard = this.items.some((item) => /^\*/.test(item));
        const dirs = Array.from(
            new Set(
                this.items
                    .filter((item) => !/^\*/.test(item))
                    .map((item) => item.substring(0, item.indexOf('/'))),
            ),
        );

        if (hasWildcard || dirs.length !== 1 || !dirs[0]) {
            return { uri: URI.file(this.root), pattern: `{${this.items}}` };
        }

        const dir = dirs[0];
        const items = this.items.map((item) => item.replace(new RegExp(`^${dir}[\\/]?`), ''));

        return { uri: URI.file(join(this.root, dir)), pattern: `{${items}}` };
    }
}
