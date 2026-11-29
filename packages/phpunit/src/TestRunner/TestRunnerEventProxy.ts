import { TeamcityEvent } from '../TestOutput';
import { type EventResultMap, TestRunnerEvent } from './TestRunnerEvent';
import type { TestRunnerObserver } from './TestRunnerObserver';

type EventName = keyof EventResultMap;
type Listener<K extends EventName> = (result: EventResultMap[K]) => void;

export interface TestRunnerEventProxy extends Required<TestRunnerObserver> {
    on<K extends EventName>(eventName: K, fn: Listener<K>): TestRunnerEventProxy;
}

const EVENT_NAMES: EventName[] = [
    ...Object.values(TestRunnerEvent),
    ...Object.values(TeamcityEvent),
];

export function createTestRunnerEventProxy(): TestRunnerEventProxy {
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
    ) as Required<TestRunnerObserver>;

    const proxy: TestRunnerEventProxy = {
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
