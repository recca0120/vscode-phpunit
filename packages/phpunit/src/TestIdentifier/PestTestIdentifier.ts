import { type TestDefinition, TestType } from '../types';
import { fqnToPath, stripPestPrefix, uncapitalize } from '../utils';
import { isPest } from './isPest';
import { PHPUnitTestIdentifier } from './PHPUnitTestIdentifier';

export class PestTestIdentifier extends PHPUnitTestIdentifier {
    uniqueId(
        testDefinition: Pick<TestDefinition, 'type' | 'classFQN' | 'methodName' | 'annotations'>,
    ): string {
        const initialClassFQN = testDefinition.classFQN ?? '';
        if (!isPest(initialClassFQN)) {
            return super.uniqueId(testDefinition);
        }

        const { type } = testDefinition;
        const classFQN = stripPestPrefix(testDefinition.classFQN ?? '');

        if (type === TestType.namespace) {
            return `namespace:${classFQN}`;
        }

        if (type === TestType.class) {
            return classFQN;
        }

        return [
            `${fqnToPath(uncapitalize(classFQN))}.php`,
            this.getMethodName(testDefinition),
        ].join('::');
    }

    normalizeMethodName(methodName: string) {
        return methodName.replace(/\{@\*}/g, '*/');
    }
}
