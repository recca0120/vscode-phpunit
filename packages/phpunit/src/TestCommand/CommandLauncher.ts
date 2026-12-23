import { mapArgv, parseArgv } from '../Configuration/arguments';
import { CMD_TEMPLATE, CMD_TEMPLATE_QUOTED } from '../constants';
import type { PathMapper } from '../Path/PathMapper';
import type { Arg, Invocation } from './Invocation';
import { Placeholders } from './Placeholders';
import type { SpawnSpec } from './SpawnSpec';
import { quoteForRemote, remoteCommandStart } from './sshCommand';
import { VARIABLE } from './templateSegments';

export interface CommandLauncher {
    readonly paths: PathMapper;
    toSpawnSpec(invocation: Invocation): SpawnSpec;
}

type TemplateVariables = {
    php: string;
    phpargs: string;
    phpunit: string;
    phpunitargs: string;
};

const COMMAND_IN_DOUBLE_QUOTES = /`|\$(?=[\w({])|\\(?=[\\"$`]|$)/g;
const RUNS_IN_SHELL = /^ssh|sh\s+-c/;
const variable = (name: string) => `\${${name}}`;

const TEMPLATE_VARIABLES = ['php', 'phpargs', 'phpunit', 'phpunitargs'].map(variable);

const runsInShell = (template: string) =>
    RUNS_IN_SHELL.test(template) || remoteCommandStart(template) !== undefined;

export function withCommandTemplate(template: string): string {
    if (TEMPLATE_VARIABLES.some((name) => template.includes(name))) {
        return template;
    }

    return `${template} ${runsInShell(template) ? CMD_TEMPLATE_QUOTED : CMD_TEMPLATE}`;
}

export class TemplateCommandLauncher implements CommandLauncher {
    private readonly runsInShell: boolean;

    constructor(
        private readonly template: string,
        readonly paths: PathMapper,
        private readonly resolveVariables: (text: string) => string = (text) => text,
    ) {
        this.runsInShell = runsInShell(template);
    }

    toSpawnSpec(invocation: Invocation): SpawnSpec {
        const intactArgs = new Placeholders('ARG');
        const remoteValues = new Placeholders('REMOTE');
        const variables: TemplateVariables = {
            php: this.quoteIfNeeded(this.paths.toRemote(invocation.php)),
            phpargs: invocation.phpArgs.join(' '),
            phpunit: this.quoteIfNeeded(this.paths.toRemote(invocation.binary)),
            phpunitargs: invocation.args.map((arg) => this.renderArg(arg, intactArgs)).join(' '),
        };
        const template = this.quoteRemoteVariables(this.commandTemplate(variables), remoteValues);
        const quote = (arg: string) => (this.runsInShell ? this.quoteForShell(arg) : arg);
        const [runtime, ...args] = parseArgv(this.fillTemplate(template, variables))
            .map((word) => intactArgs.fillIn(word, quote))
            .filter((word) => word !== '')
            .map((word) => this.resolveVariables(word).trim())
            .map((word) => remoteValues.fillIn(word));

        return { runtime, args, options: invocation.options };
    }

    private renderArg(arg: Arg, intactArgs: Placeholders) {
        if (typeof arg === 'string') {
            return /\s/.test(arg) ? intactArgs.put(arg) : arg;
        }

        if ('intact' in arg) {
            return intactArgs.put(arg.intact);
        }

        const remote = this.paths.toRemote(arg.path);
        if (/^-.*\s/.test(remote) || (this.runsInShell && /\s/.test(remote))) {
            return intactArgs.put(remote);
        }

        return this.quoteIfNeeded(remote);
    }

    private commandTemplate(variables: TemplateVariables) {
        const template = withCommandTemplate(this.template).replace(
            /('\${(php|phpargs|phpunit|phpunitargs)}.*?')/g,
            (_m, quoted: string) => quoted.replace(/^['"]|['"]$/g, '"'),
        );

        return variables.phpargs ? template : template.replace(/\s+\$\{phpargs\}/, '');
    }

    private quoteRemoteVariables(template: string, remoteValues: Placeholders) {
        const start = remoteCommandStart(template);
        if (start === undefined) {
            return template;
        }

        const quoted = mapArgv(template.slice(start), (argument, isQuoted) =>
            argument.replace(VARIABLE, (name, offset: number) => {
                const value = this.resolveVariables(name);
                if (value === name) {
                    return name;
                }
                const textBefore = argument.slice(isQuoted ? 1 : 0, offset);
                return remoteValues.put(quoteForRemote(value, textBefore));
            }),
        );

        return template.slice(0, start) + quoted;
    }

    private fillTemplate(template: string, variables: TemplateVariables) {
        return Object.entries(variables).reduce(
            (command, [name, value]) => command.replace(variable(name), value.trim()),
            template.trim(),
        );
    }

    private quoteForShell(arg: string) {
        if (!arg.includes("'")) {
            return `'${arg}'`;
        }

        return `"${arg.replace(COMMAND_IN_DOUBLE_QUOTES, '\\$&').replace(/"/g, '\\"')}"`;
    }

    private quoteIfNeeded(value: string) {
        const hasSpaces = value?.includes(' ');
        const isUnquoted = !/^["']/.test(value);
        const isPath = /[/\\]/.test(value);

        if (hasSpaces && isUnquoted && isPath) {
            return `"${value}"`;
        }
        return value;
    }
}
