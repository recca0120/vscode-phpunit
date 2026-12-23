import type { FileInfo } from '../Interpreter/types';
import type { ParseResult } from './ParseResult';
import { extractPestTests } from './PestTestExtractor';
import { extractPhpUnitTests } from './PhpUnitTestExtractor';

export function extractTests(
    fileInfo: FileInfo,
    file: string,
    root: string,
): ParseResult | undefined {
    return extractPestTests(fileInfo, file, root) ?? extractPhpUnitTests(fileInfo, file);
}
