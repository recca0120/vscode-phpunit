import type { IConfiguration } from '../Configuration';
import { type Arg, intactArg, pathArg } from './Invocation';

const FILTER = /^--filter=/;

export class PhpUnitArguments {
    private readonly program: string;

    constructor(private readonly configuration: IConfiguration) {
        this.program = `${configuration.get('command') ?? ''} ${configuration.get('phpunit') ?? ''}`;
    }

    build(testArguments: string): Arg[] {
        const userArgs = this.configuration.arguments(testArguments);
        const lastFilter = userArgs.filter((arg) => FILTER.test(arg)).pop();

        return [
            ...userArgs.map((arg) =>
                lastFilter && FILTER.test(arg) ? intactArg(lastFilter) : pathArg(arg),
            ),
            '--colors=always',
            ...this.outputArgs(userArgs),
            ...(lastFilter && /paratest/.test(this.program) ? ['--functional'] : []),
        ];
    }

    private outputArgs(userArgs: string[]): string[] {
        const hasOwnLog = userArgs.some((arg) => /^--log-teamcity\b/.test(arg));
        if (hasOwnLog || !this.isPestParallel(userArgs)) {
            return ['--teamcity'];
        }

        return ['--log-teamcity=php://stdout', '--no-progress'];
    }

    private isPestParallel(userArgs: string[]): boolean {
        if (!/\bpest\b/.test(this.program)) {
            return false;
        }

        return (
            /\s--parallel\b/.test(this.program) ||
            userArgs.some((arg) => arg === '--parallel' || arg === '-p')
        );
    }
}
