import { parseArgv } from '../Configuration/arguments';
import { VAR_PHP, VAR_PHPARGS, VAR_PHPUNIT, VAR_PHPUNITARGS } from '../constants';
import type { PathMapper } from '../Path/PathMapper';
import { type CommandLauncher, withCommandTemplate } from './CommandLauncher';
import type { Arg, Invocation } from './Invocation';
import type { SpawnSpec } from './SpawnSpec';
import {
    escapeInQuotes,
    escapeInSingleQuotes,
    isShellQuote,
    posixWord,
    shellWord,
} from './shellQuoting';
import { quoteForRemote, remoteCommandStart } from './sshCommand';
import { type Quote, quoteOf, splitSegments, VARIABLE } from './templateSegments';

const OPERATOR = /&&|(?:^|\s)\|\|?(?:\s|$)|;(?:\s|$)|(?:^|\s)(?:\d|&)?>|(?:^|\s)\d?<\s*\S/;
const COMMAND_END = /&&|\|\|?|;/g;

type Place = {
    quote: Quote;
    remoteQuote: Quote;
    alone: boolean;
    inSsh: boolean;
    textBefore: string;
};

const withoutQuotedText = (text: string) =>
    splitSegments(text)
        .map((segment) => (quoteOf(segment) ? '""' : segment.replace(/\\[^\w]/g, '_')))
        .join('')
        .replace(VARIABLE, '_');

export function usesShellOperators(template: string): boolean {
    return OPERATOR.test(withoutQuotedText(template)) && remoteCommandStart(template) === undefined;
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
            const templateQuote = quoteOf(segment);
            const quote = isShellQuote(segment[0]) ? templateQuote : '';
            const start = written;
            written += segment.replace(VARIABLE, (variable, offset: number) =>
                this.render(variable, invocation, {
                    quote,
                    remoteQuote: quote ? '' : templateQuote,
                    alone: segment === `${quote}${variable}${quote}`,
                    inSsh: this.isRemote(templateQuote ? start : start + segment.slice(0, offset)),
                    textBefore: this.unquoted(segment.slice(0, offset), templateQuote),
                }),
            );
        }

        return written.trim();
    }

    private lastCommand(text: string) {
        let position = 0;
        let start = 0;
        for (const segment of splitSegments(text)) {
            const operators = quoteOf(segment)
                ? []
                : [...segment.replace(/\\./g, '__').matchAll(COMMAND_END)];
            for (const operator of operators) {
                start = position + operator.index + operator[0].length;
            }
            position += segment.length;
        }

        return text.slice(start);
    }

    private isRemote(text: string) {
        const command = this.lastCommand(text);
        const start = remoteCommandStart(`${command}x`);

        return start !== undefined && start <= command.length;
    }

    private unquoted(text: string, quote: Quote) {
        if (!quote) {
            return '';
        }

        return quote === '"' ? text.slice(1).replace(/\\(["\\$`])/g, '$1') : text.slice(1);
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
        if (place.quote && place.alone && !place.inSsh) {
            return escapeInQuotes(remote, place.quote);
        }

        const isPath = /[/\\]/.test(remote) && !/^["']/.test(remote);

        return this.renderWords(isPath ? [remote] : parseArgv(remote), place);
    }

    private renderWords(words: readonly string[], { quote, remoteQuote, inSsh }: Place) {
        if (quote) {
            return escapeInQuotes(words.map(posixWord).join(' '), quote);
        }
        if (!inSsh) {
            return words.map(shellWord).join(' ');
        }

        return words
            .map(posixWord)
            .map((word) => shellWord(remoteQuote ? escapeInSingleQuotes(word) : word))
            .join(' ');
    }

    private renderOther(variable: string, { quote, remoteQuote, inSsh, textBefore }: Place) {
        const value = this.resolveVariables(variable);
        if (value === variable) {
            return variable;
        }

        const word = inSsh ? quoteForRemote(value, textBefore) : value;
        if (quote) {
            return escapeInQuotes(word, quote);
        }

        return shellWord(inSsh && remoteQuote ? escapeInSingleQuotes(word) : word);
    }

    private valueOf(arg: Arg): string {
        if (typeof arg === 'string') {
            return arg;
        }

        return 'intact' in arg ? arg.intact : this.paths.toRemote(arg.path);
    }
}
