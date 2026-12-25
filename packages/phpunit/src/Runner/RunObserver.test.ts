import { describe, expectTypeOf, it } from 'vitest';
import type { TeamcityEvent } from '../TestOutput';
import type { EventResultMap, RunnerEvent } from './RunnerEvent';
import type { RunObserver } from './RunObserver';

describe('RunObserver', () => {
    it('has a handler for every RunnerEvent', () => {
        expectTypeOf<RunnerEvent>().toExtend<keyof EventResultMap>();
        expectTypeOf<RunnerEvent>().toExtend<keyof RunObserver>();
    });

    it('has a handler for every TeamcityEvent', () => {
        expectTypeOf<TeamcityEvent>().toExtend<keyof EventResultMap>();
        expectTypeOf<TeamcityEvent>().toExtend<keyof RunObserver>();
    });

    it('allows implementing only some handlers', () => {
        expectTypeOf<{
            testFailed: () => void;
            error: () => void;
        }>().toExtend<RunObserver>();
    });
});
