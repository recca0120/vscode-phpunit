import { describe, expect, it } from 'vitest';
import { EOL } from '../constants';
import { TeamcityEvent, type TestFailed, type TestStarted } from '../TestOutput/types';
import { Printer } from './Printer';
import { PRESET_COLLISION } from './PrinterConfig';

const test = (name: string) => ({
    id: `Mail (Tests\\Mail)::${name}`,
    name,
    flowId: 1,
    locationHint: `php_qn:///app/tests/MailTest.php::\\Tests\\MailTest::${name}`,
    file: '/app/tests/MailTest.php',
});

const started = (name: string): TestStarted => ({
    ...test(name),
    event: TeamcityEvent.testStarted,
});

const failed = (name: string, message: string): TestFailed => ({
    ...test(name),
    event: TeamcityEvent.testFailed,
    category: 'risky',
    message,
    details: [],
    stackTrace: [],
    duration: 3,
});

describe('Printer output of one test', () => {
    it('shows only what the given test printed', () => {
        const printer = new Printer(PRESET_COLLISION);
        printer.testStarted(started('sends'));
        printer.appendOutput('sending');
        printer.testStarted(started('receives'));
        printer.appendOutput('receiving');

        expect(printer.flushOutput(failed('sends', 'wrong'))).toBe(`${EOL}sending${EOL}`);
        expect(printer.flushOutput(failed('sends', 'wrong'))).toBeUndefined();
        expect(printer.flushOutput()).toBe(`${EOL}receiving${EOL}`);
    });

    it('shows what PHPUnit quotes in its message as printed by the test', () => {
        const printer = new Printer(PRESET_COLLISION);

        expect(printer.flushOutput(failed('sends', 'This test printed output: hello'))).toBe(
            `${EOL}hello${EOL}`,
        );
    });

    it('leaves out TeamCity lines and text printed before any test', () => {
        const printer = new Printer(PRESET_COLLISION);
        printer.appendOutput('booting');
        printer.testStarted(started('sends'));
        printer.appendOutput("##teamcity[testStarted name='sends']");

        expect(printer.flushOutput()).toBeUndefined();
    });
});
