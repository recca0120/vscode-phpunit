import { createConnection, ProposedFeatures } from 'vscode-languageserver/node';
import { LanguageServer } from './LanguageServer';

delete process.env.ELECTRON_NO_ASAR;

new LanguageServer(createConnection(ProposedFeatures.all)).start();
