import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ComposerAutoload } from './ComposerAutoload';

describe('ComposerAutoload', () => {
    let root: string;

    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), 'composer-autoload-'));
    });

    afterEach(() => rmSync(root, { recursive: true, force: true }));

    const givenComposer = (composer: object) =>
        writeFileSync(join(root, 'composer.json'), JSON.stringify(composer));

    it('locates a class under every directory of its longest matching PSR-4 prefix first', async () => {
        givenComposer({
            autoload: { 'psr-4': { 'App\\': 'src/' } },
            'autoload-dev': { 'psr-4': { 'App\\Tests\\': ['tests/', 'legacy-tests/'] } },
        });

        const files = await new ComposerAutoload(() => root).locate('App\\Tests\\Unit\\BaseTest');

        expect(files).toEqual([
            join(root, 'tests/', 'Unit/BaseTest.php'),
            join(root, 'legacy-tests/', 'Unit/BaseTest.php'),
            join(root, 'src/', 'Tests/Unit/BaseTest.php'),
        ]);
    });

    it('locates nothing for a class outside every PSR-4 prefix or without a composer.json', async () => {
        givenComposer({ autoload: { 'psr-4': { 'App\\': 'src/' } } });

        expect(await new ComposerAutoload(() => root).locate('Vendor\\Package\\Base')).toEqual([]);
        expect(await new ComposerAutoload(() => join(root, 'missing')).locate('App\\Base')).toEqual(
            [],
        );
    });
});
