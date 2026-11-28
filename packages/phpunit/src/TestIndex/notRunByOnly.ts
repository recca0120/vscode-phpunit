import type { TestDefinition } from '../types';

const containsOnly = (tests: TestDefinition[]): boolean =>
    tests.some((test) => test.annotations?.only || containsOnly(test.children ?? []));

export const notRunByOnly = (
    queued: TestDefinition[],
    testsInFile: (file: string) => TestDefinition[] = () => [],
): TestDefinition[] => {
    const files = new Set(queued.flatMap((test) => (test.file ? [test.file] : [])));
    const runHasOnly =
        containsOnly(queued) || [...files].some((file) => containsOnly(testsInFile(file)));
    if (!runHasOnly) {
        return [];
    }

    return queued.filter((test) => test.file && !test.annotations?.only);
};
