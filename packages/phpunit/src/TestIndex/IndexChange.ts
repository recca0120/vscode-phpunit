import type { URI } from 'vscode-uri';
import type { TestDefinition } from '../types';
import type { IndexedFile } from './IndexedFile';

export interface IndexChange {
    parsed: { uri: URI; tests: TestDefinition[] }[];
    deleted: IndexedFile<TestDefinition>[];
}

export const joinChanges = (...changes: IndexChange[]): IndexChange => ({
    parsed: changes.flatMap(({ parsed }) => parsed),
    deleted: changes.flatMap(({ deleted }) => deleted),
});

export const noChange = (): IndexChange => joinChanges();
