import {
    type ComposerAutoload,
    type ConfigurationFilesPattern,
    FileGlob,
    type PHPUnitXML,
} from '@vscode-phpunit/phpunit';
import { URI } from 'vscode-uri';
import type { FilePattern } from './protocol';

const toFilePattern = (pattern: FileGlob): FilePattern => {
    const { uri, pattern: glob } = pattern.toRelativePattern();

    return { baseUri: uri.toString(), pattern: glob };
};

export class ProjectFiles {
    private constructor(
        private readonly tests: FileGlob,
        private readonly excluded: FileGlob,
        private readonly sources: FileGlob,
        private readonly configuration: ConfigurationFilesPattern,
    ) {}

    static async of(
        folder: string,
        phpUnitXML: PHPUnitXML,
        autoload: ComposerAutoload,
        configuration: ConfigurationFilesPattern,
    ): Promise<ProjectFiles> {
        const { includes: tests, excludes } = phpUnitXML.testFilePatterns(folder);
        const { includes: sources } = phpUnitXML.testFilePatterns(folder);
        for (const value of await autoload.devDirectories()) {
            const directory = { tag: 'directory', name: 'autoload-dev', value };
            tests.add(directory, '.php');
            sources.add(directory, '.php');
        }
        for (const value of await autoload.directories()) {
            sources.add({ tag: 'directory', name: 'autoload', value }, '.php');
        }

        return new ProjectFiles(tests, excludes, sources, configuration);
    }

    get include(): FilePattern {
        return toFilePattern(this.tests);
    }

    get exclude(): FilePattern {
        return toFilePattern(this.excluded);
    }

    get watched(): FilePattern[] {
        const { base, pattern } = this.configuration;

        return [toFilePattern(this.sources), { baseUri: URI.file(base).toString(), pattern }];
    }

    isTest({ fsPath }: URI): boolean {
        return this.tests.matches(fsPath);
    }

    isSource({ fsPath }: URI): boolean {
        return this.sources.matches(fsPath);
    }

    isConfiguration({ fsPath }: URI): boolean {
        const { base, pattern } = this.configuration;

        return new FileGlob(base, base, [pattern]).matches(fsPath);
    }
}
