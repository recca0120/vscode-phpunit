import { toPosixPath } from '../utils/files';
import type { PathMapper } from './PathMapper';
import { resolveSourcePath } from './resolveSourcePath';

function escapeRegExp(str: string) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function pathPrefix(prefix: string) {
    const boundary = /[\\/]$/.test(prefix) ? '' : '(?![\\w.-])';
    const isWindows = /^[a-zA-Z]:/.test(prefix);
    const pattern = isWindows
        ? prefix.split(/[\\/]/).map(escapeRegExp).join('[\\\\/]')
        : escapeRegExp(prefix);

    return new RegExp(`${pattern}${boundary}`, 'g');
}

export interface PathMapping {
    local: string;
    remote: string;
}

export class PrefixPathMapper implements PathMapper {
    constructor(
        private readonly mappings: PathMapping[],
        private readonly cwd: string,
        private readonly workspaceFolder = cwd,
    ) {}

    toLocal(path: string) {
        path = this.removePhpVfsComposer(path);

        const { prefix, pathPart, suffix } = this.splitQualifiedName(path);

        let result = pathPart;
        for (const { local, remote } of this.mappings) {
            if (!this.isSafePath(local) || remote === '.') {
                continue;
            }

            result = result.replace(pathPrefix(remote), local);
        }

        result = this.expandRelative(result);
        result = this.normalizeToWindows(result);

        return `${prefix}${result}${suffix}`;
    }

    toRemote(path: string) {
        path = this.expandRelative(path);

        for (const { local, remote } of this.mappings) {
            if (!this.isSafePath(local)) {
                continue;
            }
            path = path.replace(pathPrefix(local), remote);
        }

        path = this.normalizeToPosix(path);
        path = this.normalizeToWindows(path);

        return path;
    }

    resolveSource(path: string) {
        return resolveSourcePath(path, [...new Set([this.cwd, this.workspaceFolder])]);
    }

    private splitQualifiedName(path: string): {
        prefix: string;
        pathPart: string;
        suffix: string;
    } {
        const match = path.match(/^((?:php_qn|pest_qn|file):\/\/)?(.*?)(?=::|$)(::.*)?$/);
        if (!match) {
            return { prefix: '', pathPart: path, suffix: '' };
        }

        return {
            prefix: match[1] ?? '',
            pathPart: match[2],
            suffix: match[3] ?? '',
        };
    }

    private normalizeToPosix(path: string) {
        return !/^[a-zA-Z]:/.test(path) && path.indexOf('\\') !== -1 ? toPosixPath(path) : path;
    }

    private normalizeToWindows(path: string) {
        return path.replace(/(?<![\w])[a-zA-Z]:(?=[\\/]|$)[^:]*/g, (path) =>
            path.replace(/\//g, '\\'),
        );
    }

    private expandRelative(path: string) {
        if (!path.startsWith('./')) {
            return path;
        }

        return this.cwd ? path.replace(/^\./, this.cwd) : path;
    }

    private removePhpVfsComposer(path: string) {
        return path.replace(/phpvfscomposer:\/\//gi, '');
    }

    private isSafePath(path: string) {
        return !['/', '', ' '].includes(path);
    }
}
