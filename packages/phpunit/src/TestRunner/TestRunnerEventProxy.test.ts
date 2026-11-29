import { describe, expect, it, vi } from 'vitest';
import { TeamcityEvent, type TestFailed } from '../TestOutput';
import { TestRunnerEvent } from './TestRunnerEvent';
import { createTestRunnerEventProxy } from './TestRunnerEventProxy';

describe('TestRunnerEventProxy', () => {
    it('should notify listeners when event is emitted', () => {
        const proxy = createTestRunnerEventProxy();
        const callback = vi.fn();

        proxy.on(TestRunnerEvent.line, callback);
        proxy[TestRunnerEvent.line]('test line');

        expect(callback).toHaveBeenCalledWith('test line');
    });

    it('should notify listeners for teamcity events', () => {
        const proxy = createTestRunnerEventProxy();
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
        const proxy = createTestRunnerEventProxy();
        const callback1 = vi.fn();
        const callback2 = vi.fn();

        proxy.on(TestRunnerEvent.error, callback1);
        proxy.on(TestRunnerEvent.error, callback2);
        proxy[TestRunnerEvent.error]('some error');

        expect(callback1).toHaveBeenCalledWith('some error');
        expect(callback2).toHaveBeenCalledWith('some error');
    });
});

describe('TestRunnerEventProxy notifies a listener of every event', () => {
    it('notifies listeners of every TestRunnerEvent', () => {
        for (const event of Object.values(TestRunnerEvent)) {
            const proxy = createTestRunnerEventProxy();
            const listener = vi.fn();

            proxy.on(event, listener);
            proxy[event]('payload' as never);

            expect(listener).toHaveBeenCalledWith('payload');
        }
    });

    it('notifies listeners of every TeamcityEvent', () => {
        for (const event of Object.values(TeamcityEvent)) {
            const proxy = createTestRunnerEventProxy();
            const listener = vi.fn();

            proxy.on(event, listener);
            proxy[event]('payload' as never);

            expect(listener).toHaveBeenCalledWith('payload');
        }
    });

    it('answers only to the names of events and on', async () => {
        const proxy = createTestRunnerEventProxy() as unknown as Record<string, unknown>;

        expect(proxy.then).toBeUndefined();
        expect(proxy.toJSON).toBeUndefined();
        expect(Object.keys(proxy).sort()).toEqual(
            ['on', ...Object.values(TestRunnerEvent), ...Object.values(TeamcityEvent)].sort(),
        );
        await expect(Promise.resolve(proxy)).resolves.toBe(proxy);
    });
});
