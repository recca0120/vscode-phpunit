export type Position = {
    character: number;
    line: number;
};

export type Range = {
    start: Position;
    end: Position;
};

export enum TestType {
    workspace,
    testsuite,
    namespace,
    class,
    describe,
    method,
    dataset,
}

export type PestMarks = {
    group?: string[];
    skipped?: boolean;
    skipReason?: string;
    todo?: boolean;
    todoAssignee?: string;
    todoIssue?: string;
    only?: boolean;
    conditionalSkip?: 'onCi' | 'locally';
};

export type Annotations = PestMarks & {
    [p: string]: unknown;
    depends?: string[];
    dataProvider?: string[];
    dataset?: string[];
    testdox?: string[];
    browserTest?: boolean;
};
export type DataProvider = { dataSets: string[] } | { classFQN: string; methodName: string };

export type TestDefinition = {
    type: TestType;
    id: string;
    label: string;
    classFQN?: string;
    namespace?: string;
    className?: string;
    methodName?: string;
    children?: TestDefinition[];
    file?: string;
    start?: Position;
    end?: Position;
    annotations?: Annotations;
    testsuite?: string;
    reportedName?: string;
    dataProviders?: DataProvider[];
};
