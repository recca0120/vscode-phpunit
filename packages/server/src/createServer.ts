import type { Connection } from 'vscode-languageserver/node';

export function createServer(connection: Connection): void {
    connection.onInitialize(() => ({ capabilities: {} }));
    connection.listen();
}
