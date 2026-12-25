import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
    resolve: {
        alias: {
            '@vscode-phpunit/phpunit/testing': resolve(
                __dirname,
                '../phpunit/test-support/testing.ts',
            ),
            '@vscode-phpunit/language-server/testing': resolve(
                __dirname,
                '../language-server/test-support/inMemoryServer.ts',
            ),
            '@vscode-phpunit/phpunit': resolve(__dirname, '../phpunit/src/index.ts'),
            'vscode-languageclient/node': resolve(__dirname, 'fakes/languageClient.ts'),
            vscode: resolve(__dirname, 'fakes/vscode/index.ts'),
        },
    },
    test: {
        globals: false,
        environment: 'node',
        clearMocks: true,
        coverage: {
            provider: 'v8',
            reportsDirectory: 'coverage',
            allowExternal: true,
        },
        setupFiles: [
            'reflect-metadata',
            'fakes/vscode/require.ts',
            'fakes/vscode/setup.ts',
            'fakes/childProcess.ts',
        ],
        exclude: ['node_modules', 'out', 'tests/', '.vscode-test'],
        projects: [
            {
                extends: true,
                test: {
                    name: 'unit',
                    include: ['**/__tests__/**/*.test.[jt]s?(x)', '**/?(*.)+(spec|test).[tj]s?(x)'],
                    exclude: ['src/extension.*.test.ts'],
                },
            },
            {
                extends: true,
                test: {
                    name: 'acceptance',
                    include: ['src/extension.*.test.ts'],
                    testTimeout: 30_000,
                },
            },
        ],
    },
});
