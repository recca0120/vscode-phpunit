import type { TestResult } from '../types';

const EVALUATED_CODE =
    /eval\(\)'d code::\\?P\\(?<className>[^:]+)(?:::(?<method>__pest_evaluable_.+?)(?<dataSet> with data set .+)?)?$/s;
const EVALUATED_NAME = /^__pest_evaluable_/;
const DESCRIBE_SEPARATOR = '` → ';
const DATA_SET = / with data set .+$/s;

type KnownFile = { file: string; className: string; idByMethod: Map<string, string> };

function evaluable(title: string) {
    const words = title.replace(/_/g, '__').replace(/ /g, '_');

    return `__pest_evaluable_${words.replace(/[^\w\u0080-\uffff]/g, '_')}`;
}

function classNameOf(file: string) {
    return file
        .replace(/\.[^/]*$/, '')
        .replace(/%[a-f0-9]{2}/gi, '')
        .replace(/\//g, '\\')
        .replace(/[^\p{L}\p{N}\\]/gu, '');
}

export class PestParallelFixer {
    private readonly knownFiles = new Map<string, KnownFile>();
    private readonly fileByClassName = new Map<string, KnownFile | undefined>();

    constructor(knownIds: Iterable<string> = []) {
        for (const id of knownIds) {
            this.remember(id.replace(DATA_SET, ''));
        }
    }

    restoreId(result?: TestResult): TestResult | undefined {
        if (!result || !('locationHint' in result)) {
            return result;
        }

        const evaluated = String(result.locationHint).match(EVALUATED_CODE)?.groups;
        if (!evaluated) {
            return result;
        }

        const { className, method, dataSet = '' } = evaluated;
        const known = this.findFile(className);
        if (!known) {
            return result;
        }
        if (!method) {
            return { ...result, id: known.file, file: known.file };
        }

        const id = known.idByMethod.get(method);

        return id ? { ...result, id: `${id}${dataSet}`, file: known.file } : result;
    }

    restoreName(result?: TestResult): TestResult | undefined {
        if (!result || !('name' in result) || !('id' in result)) {
            return result;
        }

        const { id, name } = result as { id?: string; name: string };
        const separator = id?.indexOf('.php::') ?? -1;
        if (!id || separator === -1 || !EVALUATED_NAME.test(name)) {
            return result;
        }

        return { ...result, name: id.slice(separator + '.php::'.length) } as TestResult;
    }

    private remember(id: string): void {
        const [file, ...title] = id.split('::');
        if (!file.endsWith('.php') || title.length === 0) {
            return;
        }

        const known = this.knownFiles.get(file) ?? {
            file,
            className: classNameOf(file),
            idByMethod: new Map(),
        };
        known.idByMethod.set(evaluable(title.join('::')), id);
        this.rememberInnermostDescribe(known, title.join('::'));
        this.knownFiles.set(file, known);
    }

    private rememberInnermostDescribe({ file, idByMethod }: KnownFile, title: string): void {
        const describes = title.split(DESCRIBE_SEPARATOR);
        if (describes.length < 3) {
            return;
        }

        const innermost = describes.slice(-2).join(DESCRIBE_SEPARATOR);
        const method = evaluable(innermost);
        if (!idByMethod.has(method)) {
            idByMethod.set(method, `${file}::${innermost}`);
        }
    }

    private findFile(className: string): KnownFile | undefined {
        if (!this.fileByClassName.has(className)) {
            this.fileByClassName.set(className, this.matchFile(className));
        }

        return this.fileByClassName.get(className);
    }

    private matchFile(className: string): KnownFile | undefined {
        const reported = `\\${className}`.toLowerCase();

        return [...this.knownFiles.values()]
            .filter((known) => reported.endsWith(`\\${known.className}`.toLowerCase()))
            .sort((a, b) => b.className.length - a.className.length)[0];
    }
}
