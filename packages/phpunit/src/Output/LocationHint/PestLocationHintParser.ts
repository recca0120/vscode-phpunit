import { PestTestIdentifier } from '../../TestIdentifier/PestTestIdentifier';
import { TestType } from '../../types';
import { toPosixPath } from '../../utils';
import { PestV1Fixer } from '../Fixers/PestV1Fixer';
import { PestV2Fixer } from '../Fixers/PestV2Fixer';
import type { LocationHintParser } from './LocationHintParser';

const isClassName = (name: string) => name.includes('\\') && !/^[A-Za-z]:\\/.test(name);

export class PestLocationHintParser implements LocationHintParser {
    constructor(private readonly testIdentifier = new PestTestIdentifier()) {}

    parse(locationHint: string, name: string, root?: string) {
        const matched = locationHint.match(
            /(pest_qn|file):\/\/(?<id>(?<prefix>[\w\s]+)\((?<classFQN>[\w\\]+)\)(::(?<method>.+))?)/,
        );
        if (!matched) {
            const raw = locationHint.replace(/(pest_qn|file):\/\//, '');
            const sepIdx = raw.indexOf('::');
            const normalized =
                sepIdx === -1
                    ? toPosixPath(raw)
                    : toPosixPath(raw.slice(0, sepIdx)) + raw.slice(sepIdx);
            const location = PestV1Fixer.normalizeLocationHint(normalized, root);
            const id = this.testIdentifier.normalizeMethodName(
                PestV2Fixer.decodeEvaluableId(location, name),
            );
            const file = location.split('::')[0];

            if (id === file && !isClassName(name)) {
                return { id: name, file: '' };
            }

            return { id, file };
        }

        const methodName = this.testIdentifier.normalizeMethodName(matched.groups?.method ?? '');
        if (!methodName) {
            return { id: name, file: '' };
        }

        const classFQN = matched.groups?.classFQN;
        const id = this.testIdentifier.uniqueId({ type: TestType.method, classFQN, methodName });

        return { id, file: '' };
    }
}
