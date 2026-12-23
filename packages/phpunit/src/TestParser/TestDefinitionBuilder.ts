import { TestIdentifierFactory } from '../TestIdentifier/TestIdentifierFactory';
import type { Range, TestDefinition } from '../types';

type TestDetails = Omit<TestDefinition, 'id' | 'label' | 'file' | 'start' | 'end'> & {
    label?: string;
    range?: Range;
};

export class TestDefinitionBuilder {
    private readonly identifier;

    constructor(
        fqn: string,
        private readonly file: string,
    ) {
        this.identifier = TestIdentifierFactory.create(fqn);
    }

    build({ label, range, ...details }: TestDetails): TestDefinition {
        return {
            ...details,
            ...range,
            file: this.file,
            id: this.identifier.uniqueId(details),
            label: this.identifier.generateLabel({ ...details, label }),
        };
    }
}
