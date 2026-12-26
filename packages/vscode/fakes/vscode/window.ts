import { vi } from 'vitest';
import { Disposable } from './types';

const window = {
    createOutputChannel: vi.fn().mockImplementation(() => {
        return {
            append: vi.fn(),
            appendLine: vi.fn(),
            clear: vi.fn(),
            show: vi.fn(),
            dispose: vi.fn(),
            logLevel: 3,
            onDidChangeLogLevel: () => new Disposable(),
            debug: vi.fn(),
            error: vi.fn(),
            info: vi.fn(),
            trace: vi.fn(),
            warn: vi.fn(),
        };
    }),
    showErrorMessage: vi.fn(async () => undefined),
    showWarningMessage: vi.fn(async () => undefined),
    showInformationMessage: vi.fn(async () => undefined),
    showQuickPick: vi.fn(async () => undefined),
    activeTextEditor: undefined as unknown,
    visibleTextEditors: [],
    onDidChangeVisibleTextEditors: () => new Disposable(),
    tabGroups: { all: [], onDidChangeTabs: () => new Disposable() },
};

export { window };
