import type { ProjectParams } from '@vscode-phpunit/language-server/protocol';
import type { TestSuites } from '@vscode-phpunit/phpunit';

export class Project implements TestSuites {
    private suites: ProjectParams['testSuites'] = [];

    constructor(private location: string) {}

    update({ root, testSuites }: ProjectParams): void {
        this.location = root;
        this.suites = testSuites;
    }

    root(): string {
        return this.location;
    }

    testSuiteNames(): string[] {
        return this.suites.map(({ name }) => name);
    }

    testSuiteDirectories(suiteName: string): string[] {
        return this.suites.find(({ name }) => name === suiteName)?.directories ?? [];
    }
}
