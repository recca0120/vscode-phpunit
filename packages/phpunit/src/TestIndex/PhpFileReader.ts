import type { ClassDescriptor } from '../Interpreter/types';
import type { PHPUnitXML } from '../PHPUnitXML/PHPUnitXML';
import type { ParseResult } from '../TestParser/ParseResult';
import type { TestParser } from '../TestParser/TestParser';
import { ParsedFiles } from './ParsedFiles';
import { ReadAhead } from './ReadAhead';

export class PhpFileReader {
    private readonly texts: ReadAhead;
    private readonly parsedFiles = new ParsedFiles();

    constructor(
        private readonly phpUnitXML: PHPUnitXML,
        private readonly testParser: TestParser,
    ) {
        this.texts = new ReadAhead(testParser.readText);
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

    async read(file: string, testsuite?: string): Promise<ParseResult | undefined> {
        const text = await this.texts.read(file);
        const key = JSON.stringify([file, testsuite, this.phpUnitXML.root()]);

        return this.parsedFiles.resultOf(key, text, () =>
            this.testParser.parse(text, file, testsuite),
        );
    }

    async readClasses(file: string): Promise<ClassDescriptor[]> {
        return this.testParser.parseClasses(await this.texts.read(file), file);
    }
}
