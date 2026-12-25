import type { Connection, InitializeResult } from 'vscode-languageserver/node';

export class LanguageServer {
    constructor(private readonly connection: Connection) {}

    start(): void {
        this.connection.onInitialize(() => this.describe());
        this.connection.listen();
    }

    private describe(): InitializeResult {
        return {
            capabilities: {},
            serverInfo: { name: 'phpunit-language-server' },
        };
    }
}
