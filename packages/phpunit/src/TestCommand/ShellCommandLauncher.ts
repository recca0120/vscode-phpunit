import { VAR_PHP, VAR_PHPARGS, VAR_PHPUNIT, VAR_PHPUNITARGS } from '../constants';
import type { PathMapper } from '../Path/PathMapper';
import { type CommandLauncher, withCommandTemplate } from './CommandLauncher';
import type { Arg, Invocation } from './Invocation';
import type { SpawnSpec } from './SpawnSpec';
import { escapeInQuotes, posixWord, shellWord } from './shellQuoting';

const SEGMENTS = /"(?:[^"\\]|\\.)*"|'[^']*'|(?:[^"'\\]|\\.)+|./gs;
const VARIABLE = /\$\{[^}]+\}/g;
const OPERATOR = /&&|(?:^|\s)\|\|?(?:\s|$)|;(?:\s|$)|(?:^|\s)(?:\d|&)?>|(?:^|\s)\d?<\s*\S/;
const SSH_COMMAND = /^\s*ssh\s/;

type Place = { quote: '"' | "'" | ''; alone: boolean; inSsh: boolean };

const quoteOf = (segment: string): Place['quote'] => {
    const [first] = segment;

    return segment.length > 1 && (first === '"' || first === "'") ? first : '';
};

const splitSegments = (template: string): string[] => template.match(SEGMENTS) ?? [];

export function usesShellOperators(template: string): boolean {
    if (SSH_COMMAND.test(template)) {
        return false;
    }

    const unquoted = splitSegments(template)
        .map((segment) => (quoteOf(segment) ? '""' : segment.replace(/\\./g, '_')))
        .join('')
        .replace(VARIABLE, '_');

    return OPERATOR.test(unquoted);
}

export class ShellCommandLauncher implements CommandLauncher {
    constructor(
        private readonly template: string,
        readonly paths: PathMapper,
        private readonly resolveVariables: (text: string) => string = (text) => text,
    ) {}

    toSpawnSpec(invocation: Invocation): SpawnSpec {
        return {
            runtime: this.commandLine(invocation),
            args: [],
            options: { ...invocation.options, shell: true },
        };
    }

    private commandLine(invocation: Invocation) {
        const template = withCommandTemplate(this.template);
        let written = '';
        for (const segment of splitSegments(template)) {
            const quote = quoteOf(segment);
            const start = written;
            written += segment.replace(VARIABLE, (variable, offset: number) =>
                this.render(variable, invocation, {
                    quote,
                    alone: segment === `${quote}${variable}${quote}`,
                    inSsh: SSH_COMMAND.test(
                        this.lastCommand(quote ? start : start + segment.slice(0, offset)),
                    ),
                }),
            );
        }

        return written.trim();
    }

    private lastCommand(text: string) {
        return text.split(/&&|\|\|?|;/).pop() ?? '';
    }

    private render(variable: string, invocation: Invocation, place: Place): string {
        switch (variable) {
            case VAR_PHP:
                return this.renderProgram(invocation.php, place);
            case VAR_PHPUNIT:
                return this.renderProgram(invocation.binary, place);
            case VAR_PHPARGS:
                return this.renderWords(invocation.phpArgs, place);
            case VAR_PHPUNITARGS:
                return this.renderWords(
                    invocation.args.map((arg) => this.valueOf(arg)),
                    place,
                );
            default:
                return this.renderOther(variable, place);
        }
    }

    private renderProgram(program: string, place: Place) {
        const remote = this.paths.toRemote(program);
        if (place.quote && place.alone) {
            return escapeInQuotes(remote, place.quote);
        }

        const needsQuotes = /\s/.test(remote) && /[/\\]/.test(remote) && !/^["']/.test(remote);

        return needsQuotes ? this.renderWords([remote], place) : remote;
    }

    private renderWords(words: readonly string[], { quote, inSsh }: Place) {
        if (quote) {
            return escapeInQuotes(words.map(posixWord).join(' '), quote);
        }

        return words.map((word) => shellWord(inSsh ? posixWord(word) : word)).join(' ');
    }

    private renderOther(variable: string, { quote }: Place) {
        const value = this.resolveVariables(variable);
        if (value === variable) {
            return variable;
        }

        return quote ? escapeInQuotes(value, quote) : shellWord(value);
    }

    private valueOf(arg: Arg): string {
        if (typeof arg === 'string') {
            return arg;
        }

        return 'intact' in arg ? arg.intact : this.paths.toRemote(arg.path);
    }
}
