import { type TestDefinition, TestType } from '../types';
import { capitalize, snakeCase, splitFQN, titleCase } from '../utils';
import { TestIdentifier } from './TestIdentifier';

export class PHPUnitTestIdentifier extends TestIdentifier {
    uniqueId(
        testDefinition: Pick<TestDefinition, 'type' | 'classFQN' | 'methodName' | 'annotations'>,
    ): string {
        const { type } = testDefinition;
        const stripped = testDefinition.classFQN?.replace(/Test$/i, '') ?? '';
        const { namespace, className: rawClassName } = splitFQN(stripped);
        const className = titleCase(rawClassName);
        const classFQN = namespace.length === 0 ? className : `${className} (${stripped})`;

        if (type === TestType.namespace) {
            return `namespace:${classFQN}`;
        }

        if (type === TestType.class) {
            return classFQN;
        }

        return [classFQN, this.getMethodName({ methodName: testDefinition.methodName })].join('::');
    }

    protected normalizeMethodName(methodName: string) {
        return capitalize(
            snakeCase(methodName.replace(/^test/i, '').replace(/_/g, ' ').trim()),
        ).replace(/_/g, ' ');
    }
}
