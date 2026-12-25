import type { TestNaming } from '../TestNaming/TestNaming';
import { TestNamingFactory } from '../TestNaming/TestNamingFactory';
import type { TestDefinition } from '../types';

type TestDetails = Omit<TestDefinition, 'id' | 'label' | 'file'> & { label?: string };

export class TestDefinitionBuilder {
    private readonly naming: TestNaming;

    constructor(
        fqn: string,
        private readonly file: string,
    ) {
        this.naming = TestNamingFactory.create(fqn);
    }

    build(details: TestDetails): TestDefinition {
        return {
            ...details,
            file: this.file,
            id: this.naming.uniqueId(details),
            label: this.naming.generateLabel(details),
        };
    }
}
