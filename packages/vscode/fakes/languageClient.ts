import { type InMemoryServer, startInMemoryServer } from 'phpunit-language-server/testing';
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

const runningClients = new Map<BaseLanguageClient, InMemoryServer>();

class InMemoryLanguageClient extends BaseLanguageClient {
    constructor(id: string, name: string, _server: unknown, options: LanguageClientOptions) {
        super(id, name, options);
    }

    protected async createMessageTransports() {
        const server = startInMemoryServer();
        runningClients.set(this, server);
        this.onDidChangeState(({ newState }) => {
            if (newState === State.Stopped) {
                runningClients.delete(this);
            }
        });

        return server;
    }
}

export const everyMessageIsHandled = async () => {
    await Promise.all(
        [...runningClients.keys()].map((client) => client.sendRequest('$/ping').catch(() => {})),
    );
};

export const serverIsRunning = () =>
    [...runningClients.keys()].some((client) => client.isRunning());

export const refuseMessages = async (count: number) => {
    const [[client, server]] = runningClients;
    server.refuseMessages();
    for (let sent = 0; sent < count; sent++) {
        await client.sendNotification('$/setTrace', { value: 'off' }).catch(() => {});
    }
};

export const crashServer = async () => {
    const [[client, server]] = runningClients;
    const crashed = new Promise<void>((resolve) => {
        const listening = client.onDidChangeState(({ newState }) => {
            if (newState === State.Stopped) {
                listening.dispose();
                resolve();
            }
        });
    });
    server.crash();
    await crashed;
};

export const LanguageClient = vi.fn(InMemoryLanguageClient);
