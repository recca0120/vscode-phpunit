import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { detectPestStubs, detectPhpUnitStubs } from '../../test-support/stubs';
import { requiredPestBinary } from './requiredPestBinary';

const outputOf = (cwd: string, args: string[]) => {
    const { stdout, stderr } = spawnSync('php', args, { cwd, encoding: 'utf8' });
    return `${stdout}${stderr}`;
};

describe('requiredPestBinary', () => {
    describe.each(detectPestStubs())(
        'Pest $pestVersion run with the PHPUnit binary',
        ({ root, name }) => {
            it('asks for vendor/bin/pest', () => {
                const output = outputOf(root, [
                    `${name}/vendor/bin/phpunit`,
                    '-c',
                    join(root, `${name}/phpunit.xml`),
                    '--teamcity',
                ]);

                expect(requiredPestBinary(output)).toBe('vendor/bin/pest');
            });
        },
    );

    it('reads the binary from colored output', () => {
        expect(
            requiredPestBinary(
                '\u001b[41;1m Pest\\Exceptions\\InvalidPestCommand \u001b[49;22m\n\n  \u001b[39;1mPlease run [./vendor/bin/pest] instead.\u001b[39;22m',
            ),
        ).toBe('vendor/bin/pest');
    });

    it('asks for nothing when the output is not that error', () => {
        const [phpUnit] = detectPhpUnitStubs();
        const output = phpUnit
            ? outputOf(phpUnit.root, [phpUnit.binary, ...phpUnit.args, '--teamcity'])
            : 'PHPUnit 11.5.0 by Sebastian Bergmann and contributors.';

        expect(requiredPestBinary(output)).toBeUndefined();
        expect(
            requiredPestBinary('TypeError: it(): Argument #2 ($closure) must be of type ?Closure'),
        ).toBeUndefined();
    });
});
