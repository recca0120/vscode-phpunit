import type { PathMapper } from '../Path/PathMapper';
import {
    type FailureFrame,
    TeamcityEvent,
    type TestFailed,
    type TestResult,
} from '../TestOutput/types';

function localizePath(paths: PathMapper, path: string) {
    const local = paths.toLocal(path);
    const file = paths.resolveSource(local);

    return file === local ? { file } : { file, displayFile: local };
}

const THROWABLE_PATTERN = /^\\?[A-Za-z_][\w\\]*\s?: /;
const BARE_THROWABLE_PATTERN = /^\\?[\w\\]*(Exception|Error)$/;

function categorize({ message, details }: TestFailed): TestFailed['category'] {
    if (message === 'This test did not perform any assertions' && details.length === 0) {
        return 'risky';
    }
    if (BARE_THROWABLE_PATTERN.test(message.trim())) {
        return 'error';
    }
    if (THROWABLE_PATTERN.test(message.trim()) && !message.includes('Failed asserting')) {
        return 'error';
    }

    return 'failure';
}

function locate({ file, details }: TestFailed) {
    const location = file ? details.find((frame) => frame.file === file) : undefined;
    const stackTrace: FailureFrame[] = file
        ? details.filter(
              (frame) => !location || frame.file !== location.file || frame.line !== location.line,
          )
        : [];

    return { location, stackTrace };
}

function analyze(result: TestResult): TestResult {
    if (!('event' in result) || result.event !== TeamcityEvent.testFailed) {
        return result;
    }
    const failed = result as TestFailed;
    const { location, stackTrace } = locate(failed);

    return {
        ...failed,
        category: categorize(failed),
        location: location && { file: location.file, line: location.line },
        stackTrace: stackTrace.map(({ file, line }) => ({ file, line })),
    };
}

export function finalizeResult(result: TestResult, paths: PathMapper): TestResult {
    return analyze(localizeResult(result, paths));
}

function localizeResult(result: TestResult, paths: PathMapper): TestResult {
    const replaced: Record<string, unknown> = {};

    if ('locationHint' in result && result.locationHint) {
        replaced.locationHint = paths.toLocal(result.locationHint);
    }

    if ('file' in result && result.file) {
        Object.assign(replaced, localizePath(paths, result.file));
    }

    if ('details' in result) {
        replaced.details = result.details.map(({ file, line }) => ({
            ...localizePath(paths, file),
            line,
        }));
    }

    return Object.keys(replaced).length > 0 ? { ...result, ...replaced } : result;
}
