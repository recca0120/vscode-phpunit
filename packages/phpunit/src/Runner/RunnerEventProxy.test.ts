import { describe, expect, it, vi } from 'vitest';
import { TeamcityEvent, type TestFailed } from '../TestOutput';
import { RunnerEvent } from './RunnerEvent';
import { createRunnerEventProxy } from './RunnerEventProxy';

describe('RunnerEventProxy', () => {
    it('should notify listeners when event is emitted', () => {
        const proxy = createRunnerEventProxy();
        const callback = vi.fn();

        proxy.on(RunnerEvent.line, callback);
        proxy[RunnerEvent.line]('test line');

        expect(callback).toHaveBeenCalledWith('test line');
    });

    it('should notify listeners for teamcity events', () => {
        const proxy = createRunnerEventProxy();
        const callback = vi.fn();

        proxy.on(TeamcityEvent.testFailed, callback);
        const fakeResult = {
            event: TeamcityEvent.testFailed,
            name: 'test',
            flowId: 1,
        } as unknown as TestFailed;
        proxy[TeamcityEvent.testFailed](fakeResult);

        expect(callback).toHaveBeenCalledWith(fakeResult);
    });

    it('should support multiple listeners for the same event', () => {
        const proxy = createRunnerEventProxy();
        const callback1 = vi.fn();
        const callback2 = vi.fn();

        proxy.on(RunnerEvent.error, callback1);
        proxy.on(RunnerEvent.error, callback2);
        proxy[RunnerEvent.error]('some error');

        expect(callback1).toHaveBeenCalledWith('some error');
        expect(callback2).toHaveBeenCalledWith('some error');
    });
});

describe('RunnerEventProxy notifies a listener of every event', () => {
    it('notifies listeners of every RunnerEvent', () => {
        for (const event of Object.values(RunnerEvent)) {
            const proxy = createRunnerEventProxy();
            const listener = vi.fn();

            proxy.on(event, listener);
            proxy[event]('payload' as never);

            expect(listener).toHaveBeenCalledWith('payload');
        }
    });

    it('notifies listeners of every TeamcityEvent', () => {
        for (const event of Object.values(TeamcityEvent)) {
            const proxy = createRunnerEventProxy();
            const listener = vi.fn();

            proxy.on(event, listener);
            proxy[event]('payload' as never);

            expect(listener).toHaveBeenCalledWith('payload');
        }
    });

    it('answers only to the names of events and on', async () => {
        const proxy = createRunnerEventProxy() as unknown as Record<string, unknown>;

        expect(proxy.then).toBeUndefined();
        expect(proxy.toJSON).toBeUndefined();
        expect(Object.keys(proxy).sort()).toEqual(
            ['on', ...Object.values(RunnerEvent), ...Object.values(TeamcityEvent)].sort(),
        );
        await expect(Promise.resolve(proxy)).resolves.toBe(proxy);
    });
});
