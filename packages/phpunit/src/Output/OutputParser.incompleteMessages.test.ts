import { describe, expect, it } from 'vitest';
import { OutputLineParser } from './OutputLineParser';
import { OutputParser } from './OutputParser';
import { TeamcityEvent } from './types';

describe('a TeamCity message without all its attributes', () => {
    const eventsOf = (lines: string[]) => {
        const parser = new OutputParser(new OutputLineParser('/project'));

        return lines
            .flatMap((line) => parser.restoreLines(line))
            .flatMap((line) => parser.parse(line) ?? [])
            .map((result) => ('event' in result ? result.event : undefined));
    };

    it.each([
        ['message', "##teamcity[testFailed name='test_a' details='' flowId='1']"],
        ['details', "##teamcity[testFailed name='test_a' message='Failed' flowId='1']"],
    ])('without %s still reports the test as failed', (_attribute, failed) => {
        const events = eventsOf([
            "##teamcity[testStarted name='test_a' flowId='1']",
            failed,
            failed,
            "##teamcity[testFinished name='test_a' duration='1' flowId='1']",
        ]);

        expect(events).toEqual([TeamcityEvent.testStarted, TeamcityEvent.testFailed]);
    });
});
