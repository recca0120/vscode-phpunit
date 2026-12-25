import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
    resolve: {
        alias: {
            '@vscode-phpunit/phpunit/testing': resolve(
                __dirname,
                '../phpunit/test-support/testing.ts',
            ),
            '@vscode-phpunit/phpunit': resolve(__dirname, '../phpunit/src/index.ts'),
        },
    },
    test: {
        environment: 'node',
        include: ['src/**/*.test.ts'],
        coverage: { provider: 'v8', reportsDirectory: 'coverage' },
    },
});
