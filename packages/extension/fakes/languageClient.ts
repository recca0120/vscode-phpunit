import { startInMemoryServer } from '@vscode-phpunit/language-server/testing';
import { vi } from 'vitest';
import { BaseLanguageClient, type LanguageClientOptions, RAL, State } from 'vscode-languageclient';

export * from 'vscode-languageclient';

const { setTimeout, setImmediate, setInterval, clearTimeout, clearImmediate, clearInterval } =
    globalThis;
const disposable =
    <H, A extends unknown[]>(start: (...args: A) => H, stop: (handle: H) => void) =>
    (...args: A) => {
        const handle = start(...args);

        return { dispose: () => stop(handle) };
    };

const runtime = RAL();
RAL.install({
    ...runtime,
    timer: {
        setTimeout: disposable(setTimeout, clearTimeout),
        setImmediate: disposable(setImmediate, clearImmediate),
        setInterval: disposable(setInterval, clearInterval),
    },
} as typeof runtime);

export enum TransportKind {
    stdio = 0,
    ipc = 1,
    pipe = 2,
    socket = 3,
}

const runningClients = new Set<BaseLanguageClient>();

class InMemoryLanguageClient extends BaseLanguageClient {
    constructor(id: string, name: string, _server: unknown, options: LanguageClientOptions) {
        super(id, name, options);
    }

    protected async createMessageTransports() {
        runningClients.add(this);
        this.onDidChangeState(({ newState }) => {
            if (newState === State.Stopped) {
                runningClients.delete(this);
            }
        });

        return startInMemoryServer();
    }
}

export const everyMessageIsHandled = async () => {
    await Promise.all(
        [...runningClients].map((client) => client.sendRequest('$/ping').catch(() => {})),
    );
};

export const LanguageClient = vi.fn(InMemoryLanguageClient);
