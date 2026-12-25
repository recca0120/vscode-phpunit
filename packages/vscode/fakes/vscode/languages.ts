import { minimatch } from 'minimatch';
import type { DocumentFilter, TextDocument } from 'vscode';
import { Disposable } from './types';

const matches = ({ language, scheme, pattern }: DocumentFilter, document: TextDocument) =>
    (!language || language === document.languageId) &&
    (!scheme || scheme === document.uri.scheme) &&
    (!pattern ||
        minimatch(document.uri.fsPath, typeof pattern === 'string' ? pattern : pattern.pattern));

const languages = {
    match: (selector: DocumentFilter | DocumentFilter[], document: TextDocument) =>
        [selector].flat().some((filter) => matches(filter, document)) ? 10 : 0,
    registerDocumentLinkProvider: (_selector: any, _provider: any) => new Disposable(),
};

export { languages };
