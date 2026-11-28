import { describe, expect, it } from 'vitest';
import { type TestDefinition, TestType } from '../types';
import { notRunByOnly } from './notRunByOnly';

const test = (label: string, file: string, only = false): TestDefinition => ({
    type: TestType.method,
    id: `${file}::${label}`,
    label,
    file,
    annotations: only ? { only: true } : {},
});

const marked = test('a marked', '/project/tests/AProbeTest.php', true);
const plain = test('a plain', '/project/tests/AProbeTest.php');
const other = test('b plain', '/project/tests/BProbeTest.php');

const labelsOf = (tests: TestDefinition[]) => tests.map(({ label }) => label);

describe('notRunByOnly', () => {
    it('leaves out every unmarked queued test, also those in other files', () => {
        expect(labelsOf(notRunByOnly([marked, plain, other]))).toEqual(['a plain', 'b plain']);
    });

    it('leaves out an unmarked test whose file has a marked test outside the queue', () => {
        const testsInFile = (file: string) => (file === marked.file ? [marked, plain] : []);

        expect(labelsOf(notRunByOnly([plain], testsInFile))).toEqual(['a plain']);
    });

    it('leaves out nothing when only the queue is known and none of it is marked', () => {
        expect(notRunByOnly([plain, other])).toEqual([]);
    });

    it('leaves out nothing when neither the queue nor its files have a marked test', () => {
        expect(notRunByOnly([plain, other], () => [plain, other])).toEqual([]);
    });
});
