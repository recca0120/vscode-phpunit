import { beforeEach, describe, expect, it } from 'vitest';
import { phpUnitProject } from '../../test-support/fixtures';
import { expectParsedBy } from '../../test-support/outputParser';
import { phpUnitProjectWin } from '../../test-support/windowsPath';
import { TeamcityEvent } from '.';
import { TestOutputParser } from './TestOutputParser';

describe('TestOutputParser on PHPUnit output', () => {
    let parser: TestOutputParser;
    beforeEach(() => {
        parser = new TestOutputParser();
    });

    describe('Teamcity Life Cycle', () => {
        const expectParsed = expectParsedBy(new TestOutputParser());

        it('PHPUnit version', () => {
            expectParsed('PHPUnit 9.5.25 #StandWithUkraine', {
                event: TeamcityEvent.testVersion,
                phpunit: '9.5.25',
                text: `PHPUnit 9.5.25 #StandWithUkraine`,
            });
        });

        it('Runtime', () => {
            expectParsed('Runtime:       PHP 8.1.12', {
                event: TeamcityEvent.testRuntime,
                runtime: 'PHP 8.1.12',
                text: 'Runtime:       PHP 8.1.12',
            });
        });

        it('Configuration', () => {
            expectParsed(`Configuration: ${phpUnitProject('phpunit.xml')}`, {
                event: TeamcityEvent.testConfiguration,
                configuration: phpUnitProject('phpunit.xml'),
                text: `Configuration: ${phpUnitProject('phpunit.xml')}`,
            });
        });

        it('testSuiteStarted default', () => {
            expectParsed(`##teamcity[testSuiteStarted name='default' flowId='8024']`, {
                event: TeamcityEvent.testSuiteStarted,
                name: 'default',
                flowId: 8024,
            });
        });

        it('testCount', () => {
            expectParsed(`##teamcity[testCount count='19' flowId='8024']`, {
                event: TeamcityEvent.testCount,
                count: 19,
                flowId: 8024,
            });
        });

        it('testSuiteStarted Recca0120\\VSCode\\Tests\\AssertionsTest', () => {
            expectParsed(
                `##teamcity[testSuiteStarted name='Recca0120\\VSCode\\Tests\\AssertionsTest' locationHint='php_qn://${phpUnitProjectWin('tests/AssertionsTest.php')}::\\Recca0120\\VSCode\\Tests\\AssertionsTest' flowId='8024']`,
                {
                    event: TeamcityEvent.testSuiteStarted,
                    id: 'Assertions (Recca0120\\VSCode\\Tests\\Assertions)',
                    flowId: 8024,
                },
            );
        });

        it('testStarted passed', () => {
            expectParsed(
                `##teamcity[testStarted name='test_passed' locationHint='php_qn://${phpUnitProjectWin('tests/AssertionsTest.php')}::\\Recca0120\\VSCode\\Tests\\AssertionsTest::test_passed' flowId='8024']`,
                {
                    event: TeamcityEvent.testStarted,
                    id: 'Assertions (Recca0120\\VSCode\\Tests\\Assertions)::Passed',
                    flowId: 8024,
                },
            );
        });

        it('testFinished', () => {
            expectParsed(`##teamcity[testFinished name='test_passed' duration='0' flowId='8024']`, {
                event: TeamcityEvent.testFinished,
                id: 'Assertions (Recca0120\\VSCode\\Tests\\Assertions)::Passed',
                flowId: 8024,
            });
        });

        it('testStarted failed', () => {
            expectParsed(
                `##teamcity[testStarted name='test_is_not_same' locationHint='php_qn://${phpUnitProjectWin('tests/AssertionsTest.php')}::\\Recca0120\\VSCode\\Tests\\AssertionsTest::test_is_not_same' flowId='8024']`,
                {
                    event: TeamcityEvent.testStarted,
                    id: 'Assertions (Recca0120\\VSCode\\Tests\\Assertions)::Is not same',
                    flowId: 8024,
                },
            );
        });

        it('testFailed', () => {
            expectParsed(
                `##teamcity[testFailed name='test_is_not_same' message='Failed asserting that two arrays are identical.' details=' ${phpUnitProjectWin('tests\\AssertionsTest.php')}:32|n ' duration='0' type='comparisonFailure' actual='Array &0 (|n    |'e|' => |'f|'|n    0 => |'g|'|n    1 => |'h|'|n)' expected='Array &0 (|n    |'a|' => |'b|'|n    |'c|' => |'d|'|n)' flowId='8024']`,
                undefined,
            );
        });

        it('testFinished failed', () => {
            expectParsed(
                `##teamcity[testFinished name='test_is_not_same' duration='0' flowId='8024']`,
                {
                    event: TeamcityEvent.testFailed,
                    id: 'Assertions (Recca0120\\VSCode\\Tests\\Assertions)::Is not same',
                    message: 'Failed asserting that two arrays are identical.',
                    details: [
                        {
                            file: phpUnitProjectWin('tests/AssertionsTest.php'),
                            line: 32,
                        },
                    ],
                    duration: 0,
                    type: 'comparisonFailure',
                    actual: `Array &0 (\n    'e' => 'f'\n    0 => 'g'\n    1 => 'h'\n)`,
                    expected: `Array &0 (\n    'a' => 'b'\n    'c' => 'd'\n)`,
                    flowId: 8024,
                },
            );
        });

        it('testSuiteStarted addition_provider', () => {
            expectParsed(
                `##teamcity[testSuiteStarted name='addition_provider' locationHint='php_qn://${phpUnitProjectWin('tests/AssertionsTest.php')}::\\Recca0120\\VSCode\\Tests\\AssertionsTest::addition_provider' flowId='8024']`,
                {
                    event: TeamcityEvent.testSuiteStarted,
                    id: 'Assertions (Recca0120\\VSCode\\Tests\\Assertions)::Addition provider',
                    file: phpUnitProjectWin('tests/AssertionsTest.php'),
                    locationHint: `php_qn://${phpUnitProjectWin('tests/AssertionsTest.php')}::\\Recca0120\\VSCode\\Tests\\AssertionsTest::addition_provider`,
                    flowId: 8024,
                },
            );
        });

        it('testStarted addition_provider', () => {
            expectParsed(
                `##teamcity[testStarted name='addition_provider with data set #2' locationHint='php_qn://${phpUnitProjectWin('tests/AssertionsTest.php')}::\\Recca0120\\VSCode\\Tests\\AssertionsTest::addition_provider with data set #2' flowId='8024']`,
                {
                    event: TeamcityEvent.testStarted,
                    id: 'Assertions (Recca0120\\VSCode\\Tests\\Assertions)::Addition provider with data set #2',
                    file: phpUnitProjectWin('tests/AssertionsTest.php'),
                    locationHint: `php_qn://${phpUnitProjectWin('tests/AssertionsTest.php')}::\\Recca0120\\VSCode\\Tests\\AssertionsTest::addition_provider with data set #2`,
                    flowId: 8024,
                },
            );
        });

        it('testFailed addition_provider with failed', () => {
            expectParsed(
                `##teamcity[testFailed name='addition_provider with data set #2' message='Failed asserting that 1 matches expected 2.' details=' ${phpUnitProjectWin('tests/AssertionsTest.php')}:66|n ' duration='0' type='comparisonFailure' actual='1' expected='2' flowId='8024']`,
                undefined,
            );

            expectParsed(
                `##teamcity[testFinished name='addition_provider with data set #2' duration='0' flowId='8024']`,
                {
                    event: TeamcityEvent.testFailed,
                    id: 'Assertions (Recca0120\\VSCode\\Tests\\Assertions)::Addition provider with data set #2',
                    file: phpUnitProjectWin('tests/AssertionsTest.php'),
                    locationHint: `php_qn://${phpUnitProjectWin('tests/AssertionsTest.php')}::\\Recca0120\\VSCode\\Tests\\AssertionsTest::addition_provider with data set #2`,
                    message: 'Failed asserting that 1 matches expected 2.',
                    details: [
                        {
                            file: phpUnitProjectWin('tests/AssertionsTest.php'),
                            line: 66,
                        },
                    ],
                    type: 'comparisonFailure',
                    actual: '1',
                    expected: '2',
                    duration: 0,
                    flowId: 8024,
                },
            );
        });

        it('testSuiteFinished Recca0120\\VSCode\\Tests\\AssertionsTest', () => {
            expectParsed(
                `##teamcity[testSuiteFinished name='Recca0120\\VSCode\\Tests\\AssertionsTest' flowId='8024']`,
                {
                    event: TeamcityEvent.testSuiteFinished,
                    id: 'Assertions (Recca0120\\VSCode\\Tests\\Assertions)',
                    flowId: 8024,
                },
            );
        });

        it('testSuiteFinished default', () => {
            expectParsed(`##teamcity[testSuiteFinished name='default' flowId='8024']`, {
                event: TeamcityEvent.testSuiteFinished,
                name: 'default',
                flowId: 8024,
            });
        });

        it('TestCount', () => {
            expectParsed(`##teamcity[testCount count='19' flowId='8024']`, {
                event: TeamcityEvent.testCount,
                count: 19,
                flowId: 8024,
            });
        });

        it('TestSummary', () => {
            expectParsed(
                'Tests: 19, Assertions: 15, Errors: 2, Failures: 4, Skipped: 1, Incomplete: 1, Risky: 2.',
                {
                    event: TeamcityEvent.testResultSummary,
                    text: 'Tests: 19, Assertions: 15, Errors: 2, Failures: 4, Skipped: 1, Incomplete: 1, Risky: 2.',
                    tests: 19,
                    assertions: 15,
                    errors: 2,
                    failures: 4,
                    skipped: 1,
                    incomplete: 1,
                    risky: 2,
                    failed: 6,
                    passed: 11,
                },
            );
        });

        it('empty line', () => {
            expectParsed('', undefined);
        });
    });

    it('testFailed test_throw_exception', () => {
        const contents = [
            `##teamcity[testStarted name='test_throw_exception' locationHint='php_qn://${phpUnitProject('tests/CalculatorTest.php')}::\\Recca0120\\VSCode\\Tests\\CalculatorTest::test_throw_exception' flowId='28756']`,
            `##teamcity[testFailed name='test_throw_exception' message='Exception' details='${phpUnitProject('src/Calculator.php')}:21|n${phpUnitProject('tests/CalculatorTest.php')}:54|n' duration='0' flowId='28756']`,
            `##teamcity[testFailed name='test_throw_exception' message='This test did not perform any assertions' details='' duration='15' flowId='28756']`,
            `##teamcity[testFinished name='test_throw_exception' duration='15' flowId='28756']`,
        ];

        let result: ReturnType<typeof parser.parse>;
        for (const content of contents) {
            result = parser.parse(content);
        }

        expect(result).toEqual(
            expect.objectContaining({
                event: TeamcityEvent.testFailed,
                name: 'test_throw_exception',
                locationHint: `php_qn://${phpUnitProject('tests/CalculatorTest.php')}::\\Recca0120\\VSCode\\Tests\\CalculatorTest::test_throw_exception`,
                flowId: 28756,
                id: 'Calculator (Recca0120\\VSCode\\Tests\\Calculator)::Throw exception',
                file: phpUnitProject('tests/CalculatorTest.php'),
                message: 'Exception\n\nThis test did not perform any assertions',
                details: [
                    {
                        file: phpUnitProject('src/Calculator.php'),
                        line: 21,
                    },
                    {
                        file: phpUnitProject('tests/CalculatorTest.php'),
                        line: 54,
                    },
                ],
                duration: 15,
            }),
        );
    });

    const hint = "locationHint='php_qn:///srv/tests/FailsTest.php::\\Tests\\FailsTest' flowId='1'";
    const fault =
        "name='Tests\\FailsTest' message='RuntimeException: class' details='/srv/tests/FailsTest.php:3|n' duration='0' flowId='1'";

    it.each([
        [
            'PHPUnit 10 and 11',
            [`##teamcity[testFailed ${fault}]`, `##teamcity[testSuiteFinished ${fault}]`],
        ],
        [
            'PHPUnit 12',
            [
                `##teamcity[testFailed ${fault}]`,
                `##teamcity[testSuiteFinished ${fault}]`,
                "##teamcity[testSuiteFinished name='Tests\\FailsTest' flowId='1']",
            ],
        ],
        [
            'PHPUnit 13',
            [
                "##teamcity[testStarted name='Tests\\FailsTest' flowId='1']",
                `##teamcity[testFailed ${fault}]`,
                "##teamcity[testFinished name='Tests\\FailsTest' duration='0' flowId='1']",
                "##teamcity[testSuiteFinished name='Tests\\FailsTest' flowId='1']",
            ],
        ],
    ])('reports a class that fails in setUpBeforeClass once with %s', (_, printed) => {
        parser.parse("##teamcity[testSuiteStarted name='default' flowId='1']");
        parser.parse(`##teamcity[testSuiteStarted name='Tests\\FailsTest' ${hint}]`);

        const results = printed.map((line) => parser.parse(line)).filter((result) => !!result);

        expect(results).toEqual([
            expect.objectContaining({
                event: TeamcityEvent.testFailed,
                id: 'Fails (Tests\\Fails)',
                file: '/srv/tests/FailsTest.php',
                message: 'RuntimeException: class',
                details: [{ file: '/srv/tests/FailsTest.php', line: 3 }],
            }),
        ]);
        expect(parser.parse("##teamcity[testSuiteFinished name='default' flowId='1']")).toEqual(
            expect.objectContaining({
                event: TeamcityEvent.testSuiteFinished,
                passed: 0,
                failed: 1,
                skipped: 0,
            }),
        );
    });

    it('reports a test that fails in setUp, for which PHPUnit 10 and later print no testStarted', () => {
        const contents = [
            `##teamcity[testSuiteStarted name='App\\Tests\\Ecommerce\\Offer\\Synchronizer\\PriceSynchronizerTest' locationHint='php_qn:///srv/app/tests/Ecommerce/Offer/Synchronizer/PriceSynchronizerTest.php::\\App\\Tests\\Ecommerce\\Offer\\Synchronizer\\PriceSynchronizerTest' flowId='5161']`,
            `##teamcity[testFailed name='testProductNeedUpdateReturnsFalseWhenPriceSyncNotEnabled' message='Error: Class "App\\Ecommerce\\Offer\\Synchronizer\\PriceSynchronizer" not found' details='/srv/app/tests/Ecommerce/Offer/Synchronizer/PriceSynchronizerTest.php:28|n' duration='0' flowId='5161']`,
            `##teamcity[testSuiteFinished name='App\\Tests\\Ecommerce\\Offer\\Synchronizer\\PriceSynchronizerTest' flowId='5161']`,
        ];

        parser.parse(contents[0]);
        expect(parser.parse(contents[1])).toEqual(
            expect.objectContaining({
                event: TeamcityEvent.testFailed,
                name: 'testProductNeedUpdateReturnsFalseWhenPriceSyncNotEnabled',
                locationHint:
                    'php_qn:///srv/app/tests/Ecommerce/Offer/Synchronizer/PriceSynchronizerTest.php::\\App\\Tests\\Ecommerce\\Offer\\Synchronizer\\PriceSynchronizerTest::testProductNeedUpdateReturnsFalseWhenPriceSyncNotEnabled',
                flowId: 5161,
                id: 'Price Synchronizer (App\\Tests\\Ecommerce\\Offer\\Synchronizer\\PriceSynchronizer)::Product need update returns false when price sync not enabled',
                file: '/srv/app/tests/Ecommerce/Offer/Synchronizer/PriceSynchronizerTest.php',
                message:
                    'Error: Class "App\\Ecommerce\\Offer\\Synchronizer\\PriceSynchronizer" not found',
                details: [
                    {
                        file: '/srv/app/tests/Ecommerce/Offer/Synchronizer/PriceSynchronizerTest.php',
                        line: 28,
                    },
                ],
                duration: 0,
            }),
        );
    });

    it('reports a test that is skipped in setUp, for which PHPUnit 10 and later print no testStarted', () => {
        const contents = [
            `##teamcity[testSuiteStarted name='Tests\\Feature\\ChatControllerTest' locationHint='php_qn:///var/www/html/tests/Feature/ChatControllerTest.php::\\Tests\\Feature\\ChatControllerTest' flowId='22946']`,
            `##teamcity[testIgnored name='test_permission' message='ChatControllerTest uses PlayerService' duration='0' flowId='22946']`,
            `##teamcity[testIgnored name='test_grant_chat_token' message='ChatControllerTest uses PlayerService' duration='57' flowId='22946']`,
            `##teamcity[testIgnored name='test_grant_chat_token_with_channels' message='ChatControllerTest uses PlayerService' duration='116' flowId='22946']`,
            `##teamcity[testIgnored name='test_grant_chat_token_missing_token_without_ttl' message='ChatControllerTest uses PlayerService' duration='171' flowId='22946']`,
            `##teamcity[testSuiteFinished name='Tests\\Feature\\ChatControllerTest' flowId='22946']`,
        ];

        parser.parse(contents[0]);
        expect(parser.parse(contents[1])).toEqual(
            expect.objectContaining({
                event: TeamcityEvent.testIgnored,
                name: 'test_permission',
                locationHint:
                    'php_qn:///var/www/html/tests/Feature/ChatControllerTest.php::\\Tests\\Feature\\ChatControllerTest::test_permission',
                flowId: 22946,
                id: 'Chat Controller (Tests\\Feature\\ChatController)::Permission',
                file: '/var/www/html/tests/Feature/ChatControllerTest.php',
                message: 'ChatControllerTest uses PlayerService',
                duration: 0,
            }),
        );

        expect(parser.parse(contents[2])).toEqual(
            expect.objectContaining({
                event: TeamcityEvent.testIgnored,
                name: 'test_grant_chat_token',
                locationHint:
                    'php_qn:///var/www/html/tests/Feature/ChatControllerTest.php::\\Tests\\Feature\\ChatControllerTest::test_grant_chat_token',
                flowId: 22946,
                id: 'Chat Controller (Tests\\Feature\\ChatController)::Grant chat token',
                file: '/var/www/html/tests/Feature/ChatControllerTest.php',
                message: 'ChatControllerTest uses PlayerService',
                duration: 57,
            }),
        );
    });

    it('testStarted dataset should include data set in id', () => {
        const testOutputParser = new TestOutputParser();
        const contents = [
            `##teamcity[testSuiteStarted name='Tests\\DataProviderAttributeTest' locationHint='php_qn://${phpUnitProject('tests/DataProviderAttributeTest.php')}::\\Tests\\DataProviderAttributeTest' flowId='8024']`,
            `##teamcity[testSuiteStarted name='testAttributeProvider' locationHint='php_qn://${phpUnitProject('tests/DataProviderAttributeTest.php')}::\\Tests\\DataProviderAttributeTest::testAttributeProvider' flowId='8024']`,
            `##teamcity[testStarted name='testAttributeProvider with data set "two plus three"' locationHint='php_qn://${phpUnitProject('tests/DataProviderAttributeTest.php')}::\\Tests\\DataProviderAttributeTest::testAttributeProvider with data set "two plus three"' flowId='8024']`,
            `##teamcity[testFinished name='testAttributeProvider with data set "two plus three"' duration='2' flowId='8024']`,
            `##teamcity[testStarted name='testAttributeProvider with data set #0' locationHint='php_qn://${phpUnitProject('tests/DataProviderAttributeTest.php')}::\\Tests\\DataProviderAttributeTest::testAttributeProvider with data set #0' flowId='8024']`,
            `##teamcity[testFinished name='testAttributeProvider with data set #0' duration='0' flowId='8024']`,
            `##teamcity[testSuiteFinished name='testAttributeProvider' flowId='8024']`,
            `##teamcity[testSuiteFinished name='Tests\\DataProviderAttributeTest' flowId='8024']`,
        ];

        const results: ReturnType<typeof testOutputParser.parse>[] = [];
        for (const content of contents) {
            results.push(testOutputParser.parse(content));
        }

        expect(results[2]).toEqual(
            expect.objectContaining({
                event: TeamcityEvent.testStarted,
                id: 'Data Provider Attribute (Tests\\DataProviderAttribute)::Attribute provider with data set "two plus three"',
                file: phpUnitProject('tests/DataProviderAttributeTest.php'),
                flowId: 8024,
            }),
        );

        expect(results[4]).toEqual(
            expect.objectContaining({
                event: TeamcityEvent.testStarted,
                id: 'Data Provider Attribute (Tests\\DataProviderAttribute)::Attribute provider with data set #0',
                file: phpUnitProject('tests/DataProviderAttributeTest.php'),
                flowId: 8024,
            }),
        );
    });
});
