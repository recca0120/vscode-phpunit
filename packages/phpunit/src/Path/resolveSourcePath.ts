import { existsSync } from 'node:fs';
import { isAbsolute, join, win32 } from 'node:path';

export function resolveSourcePath(
    file: string,
    bases: string[],
    exists: (file: string) => boolean = existsSync,
): string {
    if (!file || isAbsolute(file) || win32.isAbsolute(file)) {
        return file;
    }

    return bases.map((base) => join(base, file)).find(exists) ?? file;
}
