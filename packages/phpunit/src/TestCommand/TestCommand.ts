import type { SpawnOptions } from 'node:child_process';
import type { IConfiguration } from '../Configuration';
import { type PathMapper, type PathMappings, type PathResolver, RemotePathMapper } from '../Path';
import { CoverageFiles } from '../TestCoverage/CoverageFiles';
import type { TestDefinition } from '../types';
import { cloneInstance } from '../utils';
import { type CommandLauncher, runsElsewhere, TemplateCommandLauncher } from './CommandLauncher';
import { FilterStrategyFactory } from './Filter/FilterStrategyFactory';
import { type Arg, type Invocation, intactArg, pathArg } from './Invocation';
import type { CommandOption } from './Option/CommandOption';
import { type Mode, Xdebug } from './Option/Xdebug';
import { XdebugCoverage } from './Option/XdebugCoverage';
import { XdebugDebug } from './Option/XdebugDebug';
import { ShellCommandLauncher, usesShellOperators } from './ShellCommandLauncher';
import type { SpawnSpec } from './SpawnSpec';
import { STOP_SCRIPT } from './stopScript';
import { WorkspaceFiles } from './WorkspaceFiles';

export type TestCommandInputs = {
    cwd: string;
    folder: string;
    mode?: Mode;
    launch?: { port?: number };
};

export class TestCommand {
    private arguments = '';

    constructor(
        private configuration: IConfiguration,
        private options: SpawnOptions,
        private readonly pathResolver: PathResolver,
        private commandOptions: CommandOption[] = [],
        private readonly files?: WorkspaceFiles,
    ) {}

    static async create(
        configuration: IConfiguration,
        { cwd, folder, mode, launch }: TestCommandInputs,
    ): Promise<TestCommand> {
        const options = { cwd };
        const pathMapper = new RemotePathMapper(
            options,
            configuration.get('paths') as PathMappings,
            folder,
        );
        const xdebug = await new Xdebug(configuration).setMode(mode, launch);

        return new TestCommand(
            configuration,
            options,
            pathMapper,
            xdebug.options(),
            WorkspaceFiles.of(configuration, cwd, folder),
        );
    }

    withArguments(args: string): TestCommand {
        const cloned = this.clone();
        cloned.arguments = args.trim();
        return cloned;
    }

    withCoverageClover(cloverFile: string): TestCommand {
        const cloned = this.clone();
        cloned.commandOptions = this.commandOptions.map((option) =>
            option instanceof XdebugCoverage ? option.withCloverFile(cloverFile) : option,
        );
        return cloned;
    }

    async forTests(definitions?: TestDefinition[]): Promise<TestCommand[]> {
        const commands = definitions
            ? definitions.map((definition) =>
                  this.withArguments(FilterStrategyFactory.create(definition).filter()),
              )
            : [this];
        if (!this.coverage()?.isEnabled()) {
            return commands;
        }

        const coverageFiles = new CoverageFiles(this.cwd());
        await coverageFiles.prepare();

        return commands.map((command, index) =>
            command.withCoverageClover(coverageFiles.allocate(index)),
        );
    }

    debug(): XdebugDebug | undefined {
        return this.commandOptions.find((option) => option instanceof XdebugDebug);
    }

    coverage(): XdebugCoverage | undefined {
        return this.commandOptions.find((option) => option instanceof XdebugCoverage);
    }

    cloverFile() {
        return this.coverage()?.cloverFile();
    }

    get paths(): PathMapper {
        return this.pathResolver;
    }

    build() {
        return this.launcher().toSpawnSpec(this.invocation());
    }

    buildStop(processId = 0): SpawnSpec | undefined {
        if (!runsElsewhere(this.getConfigString('command'))) {
            return undefined;
        }

        return this.launcher().toSpawnSpec({
            php: this.getConfigString('php'),
            phpArgs: [],
            binary: '-r',
            args: [intactArg(STOP_SCRIPT), String(processId), ...this.phpUnitArgs()],
            options: { ...this.options, env: this.getEnvironment() },
        });
    }

    toString() {
        const { runtime, args } = this.build();

        return `${runtime} ${args.join(' ')}`;
    }

    private cwd() {
        return String(this.options.cwd ?? '.');
    }

    private clone(): TestCommand {
        return cloneInstance(this);
    }

    private launcher(): CommandLauncher {
        const template = this.getConfigString('command');
        const Launcher = usesShellOperators(template)
            ? ShellCommandLauncher
            : TemplateCommandLauncher;

        return new Launcher(template, this.pathResolver);
    }

    private invocation(): Invocation {
        return {
            php: this.getConfigString('php'),
            phpArgs: this.enabledOptions().flatMap((option) => option.phpArgs()),
            binary: this.locate(this.getConfigString('phpunit')),
            args: this.phpUnitArgs(),
            options: { ...this.options, env: this.getEnvironment() },
        };
    }

    private phpUnitArgs(): Arg[] {
        const userArgs = this.configuration.arguments(this.arguments);
        const filters = userArgs.filter((arg) => /^--filter=/.test(arg));
        const lastFilter = filters[filters.length - 1]?.match(/^--filter=(.*)/)?.[1];

        const args: Arg[] = userArgs.map((arg) =>
            /^--filter=/.test(arg)
                ? intactArg(`--filter=${lastFilter}`)
                : pathArg(this.locateConfiguration(arg)),
        );
        args.push('--colors=always', ...this.teamcityArgs(userArgs));
        if (filters.length > 0 && this.isParaTest()) {
            args.push('--functional');
        }

        return [
            ...args,
            ...this.enabledOptions().flatMap((option) => option.phpUnitArgs(this.pathResolver)),
        ];
    }

    private locateConfiguration(arg: string) {
        return arg.replace(
            /^(--configuration=)(.+)$/,
            (_, option: string, file: string) => `${option}${this.locate(file)}`,
        );
    }

    private locate(file: string) {
        return this.files?.locate(file) ?? file;
    }

    private teamcityArgs(userArgs: string[]): string[] {
        const hasOwnLog = userArgs.some((arg) => /^--log-teamcity\b/.test(arg));
        if (hasOwnLog || !this.isPestParallel(userArgs)) {
            return ['--teamcity'];
        }

        return ['--log-teamcity=php://stdout', '--no-progress'];
    }

    private getEnvironment() {
        return {
            ...process.env,
            ...Object.assign({}, ...this.enabledOptions().map((option) => option.environment())),
            ...(this.configuration.get('environment') ?? {}),
        };
    }

    private enabledOptions(): CommandOption[] {
        return this.commandOptions.filter((option) => option.isEnabled());
    }

    private getConfigString(key: string) {
        return String(this.configuration.get(key) ?? '');
    }

    private isPestParallel(userArgs: string[]) {
        const commandLine = `${this.getConfigString('command')} ${this.getConfigString('phpunit')}`;
        if (!/\bpest\b/.test(commandLine)) {
            return false;
        }

        return (
            /\s--parallel\b/.test(commandLine) ||
            userArgs.some((arg) => arg === '--parallel' || arg === '-p')
        );
    }

    private isParaTest() {
        return (
            /paratest/.test(this.getConfigString('command')) ||
            /paratest/.test(this.getConfigString('phpunit'))
        );
    }
}
