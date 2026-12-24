import { describe, expect, it } from 'vitest';
import { URI } from 'vscode-uri';
import { phpUnitProject } from '../../test-support/fixtures';
import { generateXML } from '../../test-support/phpUnitXml';
import { PHPUnitXML, PhpParserAstParser, TestParser } from '../index';
import { TestIndex } from './TestIndex';

const phpFile = (className: string) => `<?php
use PHPUnit\\Framework\\TestCase;

class ${className} extends TestCase
{
    public function test_it_works() {}
}
`;

const uriOf = (name: string) => URI.file(phpUnitProject(`tests/${name}.php`));

const givenTestIndex = (readText: (file: string) => Promise<string>) => {
    const phpUnitXML = new PHPUnitXML().load(
        generateXML(`
            <testsuites>
                <testsuite name="default">
                    <directory>tests</directory>
                </testsuite>
            </testsuites>`),
        phpUnitProject('phpunit.xml'),
    );

    return new TestIndex(
        phpUnitXML,
        new TestParser(phpUnitXML, new PhpParserAstParser(), readText),
    );
};

describe('TestIndex reading many files', () => {
    it('starts to read the next file while the first one is still being read', async () => {
        let secondIsRead = () => {};
        const untilSecondIsRead = new Promise<void>((resolve) => {
            secondIsRead = resolve;
        });
        const testIndex = givenTestIndex(async (file) => {
            if (file.endsWith('SecondTest.php')) {
                secondIsRead();
                return phpFile('SecondTest');
            }
            await untilSecondIsRead;
            return phpFile('FirstTest');
        });

        await Promise.all([testIndex.add(uriOf('FirstTest')), testIndex.add(uriOf('SecondTest'))]);

        expect([...testIndex.files()].map(({ uri }) => uri.fsPath)).toEqual([
            uriOf('FirstTest').fsPath,
            uriOf('SecondTest').fsPath,
        ]);
    });

    it('reads every file once and keeps at most 16 texts besides the one in use', async () => {
        const names = Array.from({ length: 50 }, (_, index) => `Number${index}Test`);
        const reads: string[] = [];
        let inMemory = 0;
        let mostInMemory = 0;
        const testIndex = givenTestIndex(async (file) => {
            reads.push(file);
            inMemory++;
            mostInMemory = Math.max(mostInMemory, inMemory);
            await new Promise((resolve) => setImmediate(resolve));
            inMemory--;
            return phpFile(file.replace(/^.*[\\/]|\.php$/g, ''));
        });

        await Promise.all(names.map((name) => testIndex.add(uriOf(name))));

        expect(reads.sort()).toEqual(names.map((name) => uriOf(name).fsPath).sort());
        expect(mostInMemory).toBeLessThanOrEqual(16 + 1);
        expect([...testIndex.files()]).toHaveLength(50);
    });

    it('shows the newest text of a file that changes while it waits', async () => {
        let className = 'OldTest';
        const testIndex = givenTestIndex(async () => phpFile(className));

        const added = testIndex.add(uriOf('ChangingTest'));
        className = 'NewTest';
        const updated = testIndex.update(uriOf('ChangingTest'));
        await Promise.all([added, updated]);

        const file = testIndex.find(uriOf('ChangingTest'));
        expect(file?.tests.map(({ className: name }) => name)).toEqual(['NewTest']);
    });

    it('reports a file that could not be read while it waited, and lists the others', async () => {
        const testIndex = givenTestIndex(async (file) => {
            if (file.endsWith('MissingTest.php')) {
                throw new Error('no such file');
            }
            await new Promise((resolve) => setTimeout(resolve, 20));
            return phpFile('PresentTest');
        });

        const present = testIndex.add(uriOf('PresentTest'));
        const missing = testIndex.add(uriOf('MissingTest'));

        await expect(missing).rejects.toThrow('no such file');
        await present;
        expect(testIndex.has(uriOf('PresentTest'))).toBe(true);
    });
});
