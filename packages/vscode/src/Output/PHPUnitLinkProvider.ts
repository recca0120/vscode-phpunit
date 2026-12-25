import { isAbsolute, join } from 'node:path';
import { PrefixPathMapper } from '@vscode-phpunit/phpunit';
import {
    type CancellationToken,
    DocumentLink,
    type DocumentLinkProvider,
    Position,
    type ProviderResult,
    Range,
    type TextDocument,
} from 'vscode';
import { URI } from 'vscode-uri';

type RootedProject = { root(): string };

export class PHPUnitLinkProvider implements DocumentLinkProvider {
    private regex = /((?:[A-Z]:)?(?:\.{0,2}[\\/])?[^\s:]+\.php):(\d+)(?::(\d+))?/gi;

    constructor(private getProjects: () => RootedProject[]) {}

    provideDocumentLinks(
        document: TextDocument,
        _token: CancellationToken,
    ): ProviderResult<DocumentLink[]> {
        const links: DocumentLink[] = [];
        const projects = this.getProjects();

        for (let lineIndex = 0; lineIndex < document.lineCount; lineIndex++) {
            const line = document.lineAt(lineIndex);

            for (const match of line.text.matchAll(this.regex)) {
                const [fullMatch, filePath, lineStr] = match;
                const lineNumber = Number.parseInt(lineStr, 10);
                const resolvedPath = this.resolvePath(filePath, projects);

                const targetUri = URI.file(resolvedPath).with({
                    fragment: `L${lineNumber}`,
                });
                const start = new Position(lineIndex, match.index);
                const end = new Position(lineIndex, match.index + fullMatch.length);

                links.push(new DocumentLink(new Range(start, end), targetUri));
            }
        }

        return links;
    }

    private resolvePath(filePath: string, projects: RootedProject[]): string {
        const roots = projects.map((project) => project.root());
        for (const root of roots) {
            const resolved = new PrefixPathMapper([], root).resolveSource(filePath);
            if (resolved !== filePath) {
                return resolved;
            }
        }

        return roots.length === 0 || isAbsolute(filePath) ? filePath : join(roots[0], filePath);
    }
}
