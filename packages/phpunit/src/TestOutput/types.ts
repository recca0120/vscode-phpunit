import type { TestResultIdentify } from '../TestIdentifier/TestIdentifier';

export type { TestResultIdentify };

export enum TeamcityEvent {
    testVersion = 'testVersion',
    testRuntime = 'testRuntime',
    testConfiguration = 'testConfiguration',
    testProcesses = 'testProcesses',

    testSuiteStarted = 'testSuiteStarted',
    testCount = 'testCount',

    testStarted = 'testStarted',
    testFailed = 'testFailed',
    testIgnored = 'testIgnored',
    testFinished = 'testFinished',
    testSuiteFinished = 'testSuiteFinished',

    testDuration = 'testDuration',
    testResultSummary = 'testResultSummary',
}

type BaseResult = {
    event: TeamcityEvent;
    name: string;
    flowId: number;
};

type InfoResult = {
    event: TeamcityEvent;
    text: string;
};

export type TestSuiteStarted = BaseResult &
    TestResultIdentify &
    Partial<{
        locationHint: string;
    }>;

export type TestStarted = BaseResult &
    TestResultIdentify & {
        locationHint: string;
    };

export type TestFinished = BaseResult &
    TestResultIdentify & {
        locationHint: string;
        duration: number;
    };

export type FailureCategory = 'risky' | 'failure' | 'error';

export type FailureFrame = { file: string; line: number };

export type TestFailed = BaseResult &
    TestResultIdentify & {
        locationHint: string;
        message: string;
        details: { file: string; line: number; displayFile?: string }[];
        category: FailureCategory;
        location?: FailureFrame;
        stackTrace: FailureFrame[];
        duration: number;
        type?: string;
        actual?: string;
        expected?: string;
    };

export type TestIgnored = Omit<TestFailed, 'category' | 'location' | 'stackTrace'>;

export type TestSuiteFinished = BaseResult &
    Partial<
        TestResultIdentify & {
            locationHint: string;
        }
    > & {
        passed: number;
        failed: number;
        skipped: number;
    };

export type TestVersion = InfoResult & {
    phpunit: string;
    paratest?: string;
};

export type TestRuntime = InfoResult & {
    runtime: string;
};

export type TestConfiguration = InfoResult & {
    configuration: string;
};

export type TestProcesses = InfoResult & {
    processes: string;
};

export type TestCount = Omit<InfoResult & { count: number; flowId: number }, 'text'>;

export type TestDuration = InfoResult & {
    time: string;
    memory: string;
};

export type TestResultSummary = InfoResult & {
    tests?: number;
    assertions?: number;
    errors?: number;
    failures?: number;
    warnings?: number;
    skipped?: number;
    incomplete?: number;
    risky?: number;
    passed?: number;
    failed?: number;
    phpunitDeprecations?: number;
};

export type TestResult =
    | TestSuiteStarted
    | TestStarted
    | TestFailed
    | TestIgnored
    | TestFinished
    | TestSuiteFinished
    | TestVersion
    | TestRuntime
    | TestConfiguration
    | TestProcesses
    | TestCount
    | TestDuration
    | TestResultSummary;
