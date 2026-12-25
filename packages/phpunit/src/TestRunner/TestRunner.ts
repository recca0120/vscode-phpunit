import { TestOutputParser } from '../TestOutput';
import type { ProcessCommand } from './ProcessCommand';
import { RunObservers } from './RunObservers';
import type { EventResultMap } from './TestRunnerEvent';
import { createTestRunnerEventProxy, type TestRunnerEventProxy } from './TestRunnerEventProxy';
import { TestRunnerProcess } from './TestRunnerProcess';

export class TestRunner extends RunObservers {
    private readonly listeners: TestRunnerEventProxy;

    constructor(private readonly knownTestIds: Iterable<string> = []) {
        super();
        this.listeners = createTestRunnerEventProxy();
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

        return new TestRunnerProcess(
            command,
            this,
            TestOutputParser.forTests(this.knownTestIds, root),
        );
    }
}
