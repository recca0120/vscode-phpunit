import { OutputParser } from '../TestOutput';
import type { ProcessCommand } from './ProcessCommand';
import type { EventResultMap } from './RunnerEvent';
import { createRunnerEventProxy, type RunnerEventProxy } from './RunnerEventProxy';
import { RunnerProcess } from './RunnerProcess';
import { RunObservers } from './RunObservers';

export class Runner extends RunObservers {
    private readonly listeners: RunnerEventProxy;

    constructor(private readonly knownTestIds: Iterable<string> = []) {
        super();
        this.listeners = createRunnerEventProxy();
        this.observe(this.listeners);
    }

    on<K extends keyof EventResultMap>(
        eventName: K,
        callback: (result: EventResultMap[K]) => void,
    ): this {
        this.listeners.on(eventName, callback);

        return this;
    }

    run(command: ProcessCommand) {
        const root = command.build().options.cwd?.toString();

        return new RunnerProcess(command, this, OutputParser.forTests(this.knownTestIds, root));
    }
}
