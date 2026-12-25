import { readFile } from 'node:fs/promises';
import type { AstParser } from '../Interpreter/AstParser/AstParser';
import { interpret } from '../Interpreter/Interpreter';
import type { ClassDescriptor } from '../Interpreter/types';
import type { PHPUnitXML } from '../PHPUnitXML';
import { resolveIncludes } from './IncludeResolver';
import type { ParseResult } from './ParseResult';
import { PestTestExtractor } from './PestTestExtractor';
import { PhpUnitTestExtractor } from './PhpUnitTestExtractor';

export type ReadText = (file: string) => Promise<string>;

const textDecoder = new TextDecoder('utf-8');

export const readTextFile: ReadText = async (file) => textDecoder.decode(await readFile(file));

export class TestParser {
    constructor(
        private phpUnitXML: PHPUnitXML,
        private astParser: AstParser,
        readonly readText: ReadText = readTextFile,
    ) {}

    async parseFile(file: string, testsuite?: string): Promise<ParseResult | undefined> {
        return this.parse(await this.readText(file), file, testsuite);
    }

    parseClasses(text: string, file: string): ClassDescriptor[] {
        const ast = this.astParser.parse(text, file);

        return ast ? interpret(ast).classes : [];
    }

    parse(text: Buffer | string, file: string, testsuite?: string): ParseResult | undefined {
        const code = text.toString();
        const ast = this.astParser.parse(code, file);

        if (!ast) {
            return undefined;
        }

        const fileInfo = interpret(ast);
        const result =
            new PestTestExtractor(this.phpUnitXML.root(), file).extract(fileInfo) ??
            new PhpUnitTestExtractor(file).extract(fileInfo);

        if (!result) {
            return undefined;
        }

        for (const testDefinition of result.tests) {
            testDefinition.testsuite = testsuite;
        }

        return { ...result, includes: resolveIncludes(ast, file) };
    }
}
