import type { EventResultMap } from './TestRunnerEvent';
import type { TestRunnerEmitter, TestRunnerObserver } from './TestRunnerObserver';

export class RunObservers implements TestRunnerEmitter {
    private readonly observers: TestRunnerObserver[] = [];

    observe(observer: TestRunnerObserver) {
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
