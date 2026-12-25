import { readFile } from 'node:fs/promises';
import type { AstParser } from '../Interpreter/AstParser/AstParser';
import { interpret } from '../Interpreter/Interpreter';
import type { ClassDescriptor } from '../Interpreter/types';
import type { PHPUnitXML } from '../PHPUnitXML';
import { resolveIncludes } from './IncludeResolver';
import { ParsedFiles } from './ParsedFiles';
import type { ParseResult } from './ParseResult';
import { PestTestExtractor } from './PestTestExtractor';
import { PhpUnitTestExtractor } from './PhpUnitTestExtractor';
import { ReadAhead, type ReadText } from './ReadAhead';

export type { ReadText };

const textDecoder = new TextDecoder('utf-8');

export const readTextFile: ReadText = async (file) => textDecoder.decode(await readFile(file));

export class TestParser {
    private readonly texts: ReadAhead;
    private readonly parsedFiles = new ParsedFiles();

    constructor(
        private phpUnitXML: PHPUnitXML,
        private astParser: AstParser,
        readText: ReadText = readTextFile,
    ) {
        this.texts = new ReadAhead(readText);
    }

    readAhead(file: string): void {
        this.texts.start(file);
    }

    forget(file: string): void {
        this.texts.forget(file);
    }

    startAgain(): void {
        this.parsedFiles.startAgain();
    }

    async parseFile(file: string, testsuite?: string): Promise<ParseResult | undefined> {
        const text = await this.texts.read(file);
        const key = JSON.stringify([file, testsuite, this.phpUnitXML.root()]);

        return this.parsedFiles.resultOf(key, text, () => this.parse(text, file, testsuite));
    }

    async readClasses(file: string): Promise<ClassDescriptor[]> {
        const ast = this.astParser.parse(await this.texts.read(file), file);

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
