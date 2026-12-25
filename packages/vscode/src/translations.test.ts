import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..');
const read = (file: string) => readFileSync(join(root, file), 'utf8');
const keysOf = (file: string) => Object.keys(JSON.parse(read(file))).sort();
const unique = (texts: string[]) => [...new Set(texts)].sort();

const manifest = JSON.parse(read('package.json')).contributes;

const sourceTexts = () =>
    readdirSync(join(root, 'src'), { recursive: true, encoding: 'utf8' })
        .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'))
        .flatMap((file) => [
            ...read(join('src', file)).matchAll(/l10n\.t\(\s*'((?:[^'\\]|\\.)*)'/g),
        ])
        .map(([, text]) => text);

const manifestKeys = () =>
    [...JSON.stringify(manifest).matchAll(/"%([^"%]+)%"/g)].map(([, key]) => key);

const languages = readdirSync(join(root, 'l10n')).map((file) => file.split('.')[2]);

describe('translations', () => {
    it('shows every command name and setting description through a translation key', () => {
        const settings: Record<string, string>[] = Object.values(manifest.configuration.properties);
        const texts = [
            manifest.configuration.title,
            ...manifest.commands.map(({ title }: { title: string }) => title),
            ...settings.flatMap(({ title, description, markdownDescription }) =>
                [title, description, markdownDescription].filter(Boolean),
            ),
        ];

        expect(texts.filter((text) => !/^%[^%]+%$/.test(text))).toEqual([]);
    });

    it('has an English text for every key of package.json', () => {
        expect(keysOf('package.nls.json')).toEqual(unique(manifestKeys()));
    });

    it.each(languages)('translates every text to %s', (language) => {
        expect(keysOf(`package.nls.${language}.json`)).toEqual(keysOf('package.nls.json'));
        expect(keysOf(`l10n/bundle.l10n.${language}.json`)).toEqual(unique(sourceTexts()));
    });
});
