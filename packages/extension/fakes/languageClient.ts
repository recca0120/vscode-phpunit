import { vi } from 'vitest';

export enum TransportKind {
    stdio = 0,
    ipc = 1,
    pipe = 2,
    socket = 3,
}

const start = vi.fn(async () => {});
const stop = vi.fn(async () => {});

export const LanguageClient = vi.fn(function LanguageClient() {});
Object.assign(LanguageClient.prototype, { start, stop, needsStop: () => true });
