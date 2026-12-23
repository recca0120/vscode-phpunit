import type { SpawnOptions } from 'node:child_process';
import type { PathMappings } from './PathMappings';
import type { PathResolver } from './PathResolver';
import { PrefixPathMapper } from './PrefixPathMapper';
import { VariableResolver } from './VariableResolver';

export class RemotePathMapper implements PathResolver {
    private readonly variables: VariableResolver;
    private readonly mapper: PrefixPathMapper;

    constructor(
        private options: SpawnOptions = {},
        paths?: PathMappings,
        workspaceFolder?: string,
    ) {
        const cwd = this.fixWindowsDriveLetter((this.options?.cwd as string) ?? process.cwd());
        const workspaceRoot = workspaceFolder ? this.fixWindowsDriveLetter(workspaceFolder) : cwd;
        this.variables = new VariableResolver(cwd, workspaceRoot);

        const mappings = Object.entries(paths ?? {}).map(([local, remote]) => ({
            local: this.variables.resolve(local),
            remote: this.variables.resolve(remote),
        }));
        this.mapper = new PrefixPathMapper(mappings, cwd, workspaceRoot);
    }

    resolveVariables(path: string) {
        return this.variables.resolve(path);
    }

    toLocal(path: string) {
        return this.mapper.toLocal(path);
    }

    toRemote(path: string) {
        return this.mapper.toRemote(this.variables.resolve(path));
    }

    resolveSource(path: string) {
        return this.mapper.resolveSource(path);
    }

    private fixWindowsDriveLetter(path: string) {
        return /^\\/.test(path) ? `c:${path}` : path;
    }
}
