import type { PathMapper } from '../Path/PathMapper';
import type { TestResult } from '../TestOutput/types';

function localize(paths: PathMapper, path: string) {
    const local = paths.toLocal(path);
    const file = paths.resolveSource(local);

    return file === local ? { file } : { file, displayFile: local };
}

export function toLocalResult(result: TestResult, paths: PathMapper): TestResult {
    const replaced: Record<string, unknown> = {};

    if ('locationHint' in result && result.locationHint) {
        replaced.locationHint = paths.toLocal(result.locationHint);
    }

    if ('file' in result && result.file) {
        Object.assign(replaced, localize(paths, result.file));
    }

    if ('details' in result) {
        replaced.details = result.details.map(({ file, line }) => ({
            ...localize(paths, file),
            line,
        }));
    }

    return Object.keys(replaced).length > 0 ? { ...result, ...replaced } : result;
}
