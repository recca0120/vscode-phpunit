import type { FileInfo } from '../Interpreter/types';
import type { ParseResult } from './ParseResult';
import { PestTestExtractor } from './PestTestExtractor';
import { PhpUnitTestExtractor } from './PhpUnitTestExtractor';

export class TestExtractor {
    constructor(
        private readonly root: string,
        private readonly file: string,
    ) {}

    extract(fileInfo: FileInfo): ParseResult | undefined {
        return (
            new PestTestExtractor(this.root, this.file).extract(fileInfo) ??
            new PhpUnitTestExtractor(this.file).extract(fileInfo)
        );
    }
}
