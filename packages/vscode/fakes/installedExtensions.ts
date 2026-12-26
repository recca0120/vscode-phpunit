import { extensions } from 'vscode';

const fakeExtensions = extensions as unknown as { missing: Set<string>; change(): void };

export const withoutExtension = (id: string) => fakeExtensions.missing.add(id);

export const installExtension = (id: string) => {
    fakeExtensions.missing.delete(id);
    fakeExtensions.change();
};
