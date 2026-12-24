import { existsSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import type { IConfiguration } from '../Configuration';
import { VAR_PHP } from '../constants';

const STARTS_PHP = new RegExp(`^["']?${VAR_PHP.replace(/[${}]/g, '\\$&')}`);

export class WorkspaceFiles {
    constructor(
        private readonly cwd: string,
        private readonly folder: string,
    ) {}

    static of(configuration: IConfiguration, cwd: string, folder: string) {
        const command = String(configuration.get('command') ?? '').trim();
        const hasMappings = Object.keys(configuration.get('paths') ?? {}).length > 0;
        const runsHere = !hasMappings && (command === '' || STARTS_PHP.test(command));

        return new WorkspaceFiles(cwd, runsHere ? folder : cwd);
    }

    locate(file: string): string {
        if (this.cwd === this.folder || isAbsolute(file) || existsSync(join(this.cwd, file))) {
            return file;
        }

        const inFolder = join(this.folder, file);

        return existsSync(inFolder) ? inFolder : file;
    }
}
