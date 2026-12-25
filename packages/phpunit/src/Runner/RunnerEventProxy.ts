import { TeamcityEvent } from '../TestOutput';
import { type EventResultMap, RunnerEvent } from './RunnerEvent';
import type { RunObserver } from './RunObserver';

type EventName = keyof EventResultMap;
type Listener<K extends EventName> = (result: EventResultMap[K]) => void;

export interface RunnerEventProxy extends Required<RunObserver> {
    on<K extends EventName>(eventName: K, fn: Listener<K>): RunnerEventProxy;
}

const EVENT_NAMES: EventName[] = [...Object.values(RunnerEvent), ...Object.values(TeamcityEvent)];

export function createRunnerEventProxy(): RunnerEventProxy {
    const listeners = new Map<EventName, Listener<EventName>[]>();

    const notifiers = Object.fromEntries(
        EVENT_NAMES.map((eventName) => [
            eventName,
            (result: EventResultMap[EventName]) => {
                for (const listener of listeners.get(eventName) ?? []) {
                    listener(result);
                }
            },
        ]),
    ) as Required<RunObserver>;

    const proxy: RunnerEventProxy = {
        ...notifiers,
        on(eventName, fn) {
            listeners.set(eventName, [
                ...(listeners.get(eventName) ?? []),
                fn as Listener<EventName>,
            ]);
            return proxy;
        },
    };

    return proxy;
}
