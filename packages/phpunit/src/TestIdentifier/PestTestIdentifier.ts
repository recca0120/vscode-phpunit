import { datasetNaming } from '../Dataset/DatasetNaming';
import { type TestDefinition, TestType } from '../types';
import { fqnToPath, stripPestPrefix, toPosixPath, uncapitalize } from '../utils';
import { isPest } from './isPest';
import { PHPUnitTestIdentifier } from './PHPUnitTestIdentifier';

function toDataSetLabel(locationHint: string) {
    const matched = locationHint.match(/(?<description>.+)\swith\s\('(?<data>.+)'\)/);

    return matched?.groups?.description
        ? `${matched.groups.description} with ${datasetNaming.named(`('${matched.groups.data}')`)}`
        : locationHint;
}

const isAbsolutePath = (path: string) => /^([A-Za-z]:)?\//.test(path);

const relativeToRoot = (path: string, root?: string) => {
    if (!root) {
        return undefined;
    }
    const base = `${toPosixPath(root).replace(/\/$/, '')}/`;

    return path.toLowerCase().startsWith(base.toLowerCase()) ? path.slice(base.length) : undefined;
};

const PREFIX = '__pest_evaluable_';

function hasPrefix(id?: string) {
    return id?.includes(PREFIX) ?? false;
}

function decodeWords(encoded: string): string[] {
    return encoded
        .replace(/__/g, '\0')
        .split('_')
        .map((s) => s.replace(/\0/g, '_'));
}

function decodeDescribePart(inner: string): string {
    const words = decodeWords(inner);
    const isFQN = words.every((p) => /^[A-Z]/.test(p));
    return `\`${words.join(isFQN ? '\\' : ' ')}\``;
}

function decodeEvaluable(encoded: string): string {
    const prefixIdx = encoded.indexOf(PREFIX);
    if (prefixIdx === -1) {
        return encoded;
    }

    const methodFull = encoded.slice(prefixIdx + PREFIX.length);

    const datasetIdx = methodFull.search(/\s+with\s+data\s+set\s+/);
    const [methodPart, datasetSuffix] =
        datasetIdx >= 0
            ? [methodFull.slice(0, datasetIdx), methodFull.slice(datasetIdx)]
            : [methodFull, ''];

    const segments = methodPart.split('_\u2192_');
    const testPart = segments[segments.length - 1];
    const describeParts = segments.slice(0, -1);

    const decoded = [
        ...describeParts.map((part) => decodeDescribePart(part.replace(/^_|_$/g, ''))),
        decodeWords(testPart).join(' '),
    ].join(' \u2192 ');

    return decoded + datasetSuffix;
}

const isClassName = (name: string) => name.includes('\\') && !/^[A-Za-z]:\\/.test(name);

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

    fromLocationHint(locationHint: string, name: string, root?: string) {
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
            const location = this.normalizeLocationHint(normalized, root);
            const id = this.normalizeMethodName(this.decodeEvaluableId(location, name));
            const file = location.split('::')[0];

            if (id === file && !isClassName(name)) {
                return { id: name, file: '' };
            }

            return { id, file };
        }

        const methodName = this.normalizeMethodName(matched.groups?.method ?? '');
        if (!methodName) {
            return { id: name, file: '' };
        }

        const classFQN = matched.groups?.classFQN;
        const id = this.uniqueId({ type: TestType.method, classFQN, methodName });

        return { id, file: '' };
    }

    protected normalizeMethodName(methodName: string) {
        return methodName.replace(/\{@\*}/g, '*/');
    }

    private normalizeLocationHint(locationHint: string, root?: string) {
        if (!isAbsolutePath(locationHint)) {
            return toDataSetLabel(locationHint);
        }

        return toDataSetLabel(
            relativeToRoot(locationHint, root) ??
                locationHint.substring(locationHint.lastIndexOf('tests/')),
        );
    }

    private decodeEvaluableId(location: string, name: string) {
        if (!hasPrefix(name)) {
            return location;
        }

        const idx = name.indexOf('::');
        const methodPart = idx >= 0 ? name.substring(idx + 2) : name;
        const decoded = decodeEvaluable(methodPart);
        const file = location.split('::')[0];

        return `${file}::${decoded}`;
    }
}
