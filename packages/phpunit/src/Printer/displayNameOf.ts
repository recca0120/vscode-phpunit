import type { TestFailed, TestFinished, TestIgnored } from '../TestOutput/types';

export const displayNameOf = ({ id, name }: TestFinished | TestFailed | TestIgnored): string =>
    id.includes('::') ? name.replace(/^test_/, '') : id;
