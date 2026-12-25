export class CallHierarchyItem {}
export class CancellationError extends Error {}
export class CodeAction {}
export class CodeLens {}
export class CompletionItem {}
export class Diagnostic {}
export class InlayHint {}
export class SymbolInformation {}
export class TypeHierarchyItem {}

export enum LogLevel {
    Off = 0,
    Trace = 1,
    Debug = 2,
    Info = 3,
    Warning = 4,
    Error = 5,
}

export class CodeActionKind {
    static readonly Empty = new CodeActionKind('');

    constructor(readonly value: string) {}

    append(part: string) {
        return new CodeActionKind([this.value, part].filter(Boolean).join('.'));
    }
}
