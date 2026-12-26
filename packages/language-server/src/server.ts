import { createConnection, ProposedFeatures } from 'vscode-languageserver/node';
import { LanguageServer } from './LanguageServer';

delete process.env.ELECTRON_NO_ASAR;

const connection = createConnection(ProposedFeatures.all);
const logError = (error: unknown) =>
    connection.console.error(
        error instanceof Error ? (error.stack ?? error.message) : String(error),
    );
process.on('uncaughtException', logError);
process.on('unhandledRejection', logError);

new LanguageServer(connection).start();
