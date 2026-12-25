import type { EventResultMap } from './RunnerEvent';
import type { RunnerEmitter, RunObserver } from './RunObserver';

export class RunObservers implements RunnerEmitter {
    private readonly observers: RunObserver[] = [];

    observe(observer: RunObserver) {
        this.observers.push(observer);
    }

    emit<K extends keyof EventResultMap>(eventName: K, result: EventResultMap[K]) {
        for (const observer of this.observers) {
            const handler = observer[eventName] as
                | ((result: EventResultMap[K]) => void)
                | undefined;
            handler?.call(observer, result);
        }
    }
}
