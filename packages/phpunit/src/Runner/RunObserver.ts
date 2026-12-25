import type { EventResultMap } from './RunnerEvent';

export interface RunnerEmitter {
    emit<K extends keyof EventResultMap>(eventName: K, result: EventResultMap[K]): void;
}

export type RunObserver = Partial<{
    [K in keyof EventResultMap]: (result: EventResultMap[K]) => void;
}>;
