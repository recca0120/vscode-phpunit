import { createConnection, ProposedFeatures } from 'vscode-languageserver/node';
import { LanguageServer } from './LanguageServer';

new LanguageServer(createConnection(ProposedFeatures.all)).start();
