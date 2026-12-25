import { basename, relative } from 'node:path';
import type { ComposerAutoload } from '../Composer/ComposerAutoload';
import { PHPUNIT_TESTCASE_FQN } from '../constants';
import type { ClassInfo } from '../TestParser/ClassInfo';
import type { ParseResult } from '../TestParser/ParseResult';
import type { TestParser } from '../TestParser/TestParser';
import { checkFileExists, splitFQN } from '../utils';
import type { ClassRegistry } from './ClassRegistry';

const ancestorsOf = ({ parentFQN, traitFQNs }: ClassInfo): string[] =>
    [parentFQN, ...traitFQNs].filter((fqn): fqn is string => !!fqn && fqn !== PHPUNIT_TESTCASE_FQN);

export class AncestorLoader {
    constructor(
        private classes: ClassRegistry,
        private testParser: TestParser,
        private autoload: ComposerAutoload,
    ) {}

    async register({ classes, includes = [] }: ParseResult): Promise<void> {
        for (const cls of classes) {
            this.classes.register(cls);
        }
        for (const cls of classes) {
            await this.loadFromAutoload(cls);
        }
        if (classes.some((cls) => this.missingAncestorsOf(cls).length > 0)) {
            await this.loadFromIncludes(includes);
        }
    }

    async isWaitingFor(file: string): Promise<boolean> {
        const fileName = basename(file).toLowerCase();
        const missing = this.classes
            .missingAncestors()
            .filter((fqn) => `${splitFQN(fqn).className}.php`.toLowerCase() === fileName);

        for (const fqn of missing) {
            const candidates = await this.autoload.locate(fqn);
            if (candidates.some((candidate) => relative(candidate, file) === '')) {
                return true;
            }
        }

        return false;
    }

    private async loadFromAutoload(cls: ClassInfo): Promise<void> {
        for (const fqn of ancestorsOf(cls)) {
            if (this.classes.get(fqn)) {
                continue;
            }

            const file = await this.findExistingFile(await this.autoload.locate(fqn));
            if (file) {
                await this.loadFile(file);
            }
        }
    }

    private async loadFromIncludes(includes: string[]): Promise<void> {
        for (const file of includes) {
            if (this.classes.declaredIn(file).length > 0 || !(await checkFileExists(file))) {
                continue;
            }
            await this.loadFile(file);
        }
    }

    private async loadFile(file: string): Promise<void> {
        const parseResult = await this.testParser.parseFile(file);
        if (parseResult) {
            await this.register(parseResult);
        }
    }

    private missingAncestorsOf(cls: ClassInfo): string[] {
        return ancestorsOf(cls).filter((fqn) => !this.classes.get(fqn));
    }

    private async findExistingFile(candidates: string[]): Promise<string | undefined> {
        for (const candidate of candidates) {
            if (await checkFileExists(candidate)) {
                return candidate;
            }
        }
        return undefined;
    }
}
