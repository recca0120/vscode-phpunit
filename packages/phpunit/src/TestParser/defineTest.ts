import type { TestIdentifier } from '../TestIdentifier/TestIdentifier';
import type { Range, TestDefinition } from '../types';

type TestDetails = Omit<TestDefinition, 'id' | 'label' | 'start' | 'end'> & {
    label?: string;
    range?: Range;
};

export function defineTest(
    identifier: TestIdentifier,
    { label, range, ...details }: TestDetails,
): TestDefinition {
    return {
        ...details,
        ...range,
        id: identifier.uniqueId(details),
        label: identifier.generateLabel({ ...details, label }),
    };
}
