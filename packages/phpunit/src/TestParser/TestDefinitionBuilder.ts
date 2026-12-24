import type { TestIdentifier } from '../TestIdentifier/TestIdentifier';
import { TestIdentifierFactory } from '../TestIdentifier/TestIdentifierFactory';
import type { TestDefinition } from '../types';

type TestDetails = Omit<TestDefinition, 'id' | 'label' | 'file'> & { label?: string };

export class TestDefinitionBuilder {
    private readonly identifier: TestIdentifier;

    constructor(
        fqn: string,
        private readonly file: string,
    ) {
        this.identifier = TestIdentifierFactory.create(fqn);
    }

    build(details: TestDetails): TestDefinition {
        return {
            ...details,
            file: this.file,
            id: this.identifier.uniqueId(details),
            label: this.identifier.generateLabel(details),
        };
    }
}
