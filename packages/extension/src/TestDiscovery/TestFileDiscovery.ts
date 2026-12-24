import {
    ComposerAutoload,
    PHPUnitXML,
    type TestGlobPattern,
    XmlParseError,
} from '@vscode-phpunit/phpunit';
import { inject, injectable } from 'inversify';
import {
    type GlobPattern,
    RelativePattern,
    type Uri,
    type WorkspaceFolder,
    window,
    workspace,
} from 'vscode';
import { URI } from 'vscode-uri';
import { Configuration } from '../Configuration';
import { TestTree } from '../TestTree';
import { TYPES } from '../types';

export type WorkspaceTestPattern = {
    workspaceFolder: WorkspaceFolder;
    pattern: RelativePattern;
    exclude: RelativePattern;
    watched: RelativePattern;
    isTestFile(uri: Uri): boolean;
};

@injectable()
export class TestFileDiscovery {
    private loaded = false;

    constructor(
        @inject(Configuration) private configuration: Configuration,
        @inject(PHPUnitXML) private phpUnitXML: PHPUnitXML,
        @inject(TestTree) private testTree: TestTree,
        @inject(TYPES.WorkspaceFolder) private workspaceFolder: WorkspaceFolder,
        @inject(ComposerAutoload) private autoload: ComposerAutoload,
    ) {}

    async loadWorkspaceConfiguration(): Promise<void> {
        await this.ensureConfigLoaded();
    }

    async getWorkspaceTestPattern(): Promise<WorkspaceTestPattern> {
        await this.ensureConfigLoaded();

        const root = this.workspaceFolder.uri.fsPath;
        const { includes, excludes } = this.phpUnitXML.testFilePatterns(root);
        const { includes: watched } = this.phpUnitXML.testFilePatterns(root);
        for (const value of await this.autoload.devDirectories()) {
            const directory = { tag: 'directory', name: 'autoload-dev', value };
            includes.add(directory, '.php');
            watched.add(directory, '.php');
        }
        for (const value of await this.autoload.directories()) {
            watched.add({ tag: 'directory', name: 'autoload', value }, '.php');
        }

        const toRelativePattern = (pattern: TestGlobPattern) => {
            const { uri, pattern: glob } = pattern.toRelativePattern();
            return new RelativePattern(uri, glob);
        };

        return {
            workspaceFolder: this.workspaceFolder,
            pattern: toRelativePattern(includes),
            exclude: toRelativePattern(excludes),
            watched: toRelativePattern(watched),
            isTestFile: ({ fsPath }) => includes.matches(fsPath),
        };
    }

    getConfigFilePattern(): RelativePattern {
        const { base, pattern } = this.configuration.configurationFilesPattern(
            this.workspaceFolder.uri.fsPath,
        );

        return new RelativePattern(URI.file(base), pattern);
    }

    async reloadAll(): Promise<void> {
        this.testTree.markBusy(true);
        try {
            this.invalidateCache();
            this.testTree.clear();
            const { pattern, exclude } = await this.getWorkspaceTestPattern();
            await this.discoverTestFiles(pattern, exclude);
        } finally {
            this.testTree.markBusy(false);
        }
    }

    async discoverTestFiles(pattern: GlobPattern, exclude: GlobPattern): Promise<void> {
        const newFiles = new Set(
            (await workspace.findFiles(pattern, exclude))
                .map((f) => f.toString())
                .filter((uri) => this.isInWorkspaceFolder(uri)),
        );

        for (const file of this.testTree.files()) {
            if (!newFiles.has(file.uri.toString())) {
                this.testTree.remove(file.uri);
            }
        }

        await Promise.all([...newFiles].map((f) => this.testTree.add(URI.parse(f))));
    }

    private isInWorkspaceFolder(uri: string): boolean {
        const folderUri = this.workspaceFolder.uri.toString().replace(/\/+$/, '');

        return uri === folderUri || uri.startsWith(`${folderUri}/`);
    }

    private invalidateCache(): void {
        this.loaded = false;
        this.autoload.clear();
    }

    private async ensureConfigLoaded(): Promise<void> {
        if (this.loaded) {
            return;
        }

        const configurationFile = await this.configuration.findConfigurationFile(
            this.workspaceFolder.uri.fsPath,
        );
        this.reportConfigurationError(await this.loadConfiguration(configurationFile));

        this.loaded = true;
    }

    private async loadConfiguration(configurationFile: string | undefined) {
        if (!configurationFile) {
            this.phpUnitXML.unload().setRoot(this.workspaceFolder.uri.fsPath);
            return undefined;
        }

        try {
            await this.phpUnitXML.loadFile(configurationFile);
            return undefined;
        } catch (error) {
            if (!(error instanceof XmlParseError)) {
                throw error;
            }
            return `${configurationFile}:${error.line} ${error.message}`;
        }
    }

    private reportConfigurationError(message: string | undefined): void {
        if (!this.testTree.markError(message) && message) {
            window.showErrorMessage(`PHPUnit: ${message}`);
        }
    }
}
