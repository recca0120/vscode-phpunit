import { mapArgv, parseArgv } from '../Configuration/arguments';
import {
    CMD_TEMPLATE,
    CMD_TEMPLATE_QUOTED,
    STARTS_PHP,
    VAR_PHP,
    VAR_PHPUNIT,
    VAR_PHPUNITARGS,
} from '../constants';
import type { PathResolver } from '../Path/PathResolver';
import type { Arg, Invocation } from './Invocation';
import type { SpawnSpec } from './SpawnSpec';
import { quoteForRemote, remoteCommandStart } from './sshCommand';
import { VARIABLE } from './templateSegments';

export interface CommandLauncher {
    toSpawnSpec(invocation: Invocation): SpawnSpec;
}

type TemplateVariables = {
    php: string;
    phpargs: string;
    phpunit: string;
    phpunitargs: string;
};

const COMMAND_IN_DOUBLE_QUOTES = /`|\$(?=[\w({])|\\(?=[\\"$`]|$)/g;
const SPLIT_WHEN_PARSED = /^-.*\s|^[^-].*["']/;
const RUNS_IN_SHELL = /^ssh|sh\s+-c/;
const variable = (name: string) => `\${${name}}`;
const remoteValueToken = (index: number) => `__REMOTE_PLACEHOLDER_${index}__`;
const intactArgToken = (index: number) => `__ARG_PLACEHOLDER_${index}__`;

const TEMPLATE_VARIABLES = ['php', 'phpargs', 'phpunit', 'phpunitargs'].map(variable);

const runsInShell = (template: string) =>
    RUNS_IN_SHELL.test(template) || remoteCommandStart(template) !== undefined;

export function withCommandTemplate(template: string): string {
    if (TEMPLATE_VARIABLES.some((name) => template.includes(name))) {
        return template;
    }

    return `${template} ${runsInShell(template) ? CMD_TEMPLATE_QUOTED : CMD_TEMPLATE}`;
}

export function runsElsewhere(template: string): boolean {
    const command = template.trim();
    if (command === '' || STARTS_PHP.test(command)) {
        return false;
    }

    return [VAR_PHP, VAR_PHPUNIT, VAR_PHPUNITARGS].every((name) =>
        withCommandTemplate(command).includes(name),
    );
}

export class TemplateCommandLauncher implements CommandLauncher {
    private readonly runsInShell: boolean;

    constructor(
        private readonly template: string,
        private readonly paths: PathResolver,
    ) {
        this.runsInShell = runsInShell(template);
    }

    toSpawnSpec(invocation: Invocation): SpawnSpec {
        const intactArgs = new Map<string, string>();
        const remoteValues = new Map<string, string>();
        const variables: TemplateVariables = {
            php: this.quoteIfNeeded(this.paths.toRemote(invocation.php)),
            phpargs: invocation.phpArgs.join(' '),
            phpunit: this.quoteIfNeeded(this.paths.toRemote(invocation.binary)),
            phpunitargs: invocation.args.map((arg) => this.renderArg(arg, intactArgs)).join(' '),
        };
        const template = this.quoteRemoteVariables(this.commandTemplate(variables), remoteValues);
        const command = this.fillTemplate(template, variables);
        const [runtime, ...args] = this.restoreIntactArgs(parseArgv(command), intactArgs)
            .filter((input) => !!input)
            .map((input) => this.paths.resolveVariables(input).trim())
            .map((input) =>
                [...remoteValues].reduce(
                    (text, [token, value]) => text.split(token).join(value),
                    input,
                ),
            );

        return { runtime, args, options: invocation.options };
    }

    private renderArg(arg: Arg, intactArgs: Map<string, string>) {
        if (typeof arg === 'string') {
            return /\s/.test(arg) ? this.keepIntact(arg, intactArgs) : arg;
        }

        if ('intact' in arg) {
            return this.keepIntact(arg.intact, intactArgs);
        }

        const remote = this.paths.toRemote(arg.path);
        if (SPLIT_WHEN_PARSED.test(remote) || (this.runsInShell && /\s/.test(remote))) {
            return this.keepIntact(remote, intactArgs);
        }

        return this.quoteIfNeeded(remote);
    }

    private keepIntact(value: string, intactArgs: Map<string, string>) {
        for (const [token, existing] of intactArgs) {
            if (existing === value) {
                return token;
            }
        }
        const token = intactArgToken(intactArgs.size);
        intactArgs.set(token, value);
        return token;
    }

    private commandTemplate(variables: TemplateVariables) {
        const template = withCommandTemplate(this.template).replace(
            /('\${(php|phpargs|phpunit|phpunitargs)}.*?')/g,
            (_m, quoted: string) => quoted.replace(/^['"]|['"]$/g, '"'),
        );

        return variables.phpargs ? template : template.replace(/\s+\$\{phpargs\}/, '');
    }

    private quoteRemoteVariables(template: string, remoteValues: Map<string, string>) {
        const start = remoteCommandStart(template);
        if (start === undefined) {
            return template;
        }

        const quoted = mapArgv(template.slice(start), (argument, isQuoted) =>
            argument.replace(VARIABLE, (name, offset: number) => {
                const value = this.paths.resolveVariables(name);
                if (value === name) {
                    return name;
                }

                const token = remoteValueToken(remoteValues.size);
                const textBefore = argument.slice(isQuoted ? 1 : 0, offset);
                remoteValues.set(token, quoteForRemote(value, textBefore));

                return token;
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

    private restoreIntactArgs(tokens: string[], intactArgs: Map<string, string>) {
        if (intactArgs.size === 0) {
            return tokens;
        }

        return tokens.map((token) => {
            for (const [placeholder, arg] of intactArgs) {
                if (!token.includes(placeholder)) {
                    continue;
                }

                const value = this.runsInShell ? this.quoteForShell(arg) : arg;
                token = token.split(placeholder).join(value);
            }

            return token;
        });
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
