import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { l10n } from 'vscode';

export const useDisplayLanguage = async (language: string) => {
    const file = join(__dirname, `../l10n/bundle.l10n.${language}.json`);
    Object.assign(l10n, { bundle: JSON.parse(await readFile(file, 'utf8')) });
};
