import { PHPUnitNaming } from '../../TestNaming/PHPUnitNaming';
import { TestType } from '../../types';
import type { LocationHintParser } from './LocationHintParser';

export class PHPUnitLocationHintParser implements LocationHintParser {
    constructor(private readonly naming = new PHPUnitNaming()) {}

    parse(locationHint: string, _name: string) {
        const partsLocation = locationHint
            .replace(/^php_qn:\/\//, '')
            .replace(/::\\/g, '::')
            .split('::');
        const file = partsLocation.shift();
        const [classFQN, methodName] = partsLocation;

        const type = !methodName ? TestType.class : TestType.method;
        const id = this.naming.uniqueId({ type: type, classFQN, methodName });

        return { id, file };
    }
}
