import { escapeInDoubleQuotes, escapeInSingleQuotes, posixWord } from './shellQuoting';

const WORD = /(?:"(?:[^"\\]|\\.)*"|'[^']*'|\\.|[^\s"'\\]|["'])+/gs;
const SSH = /(?:^|[/\\])ssh(?:\.exe)?$/;
const OPTION_WITH_VALUE = /^-[^BbcDEeFIiJLlmOoPpQRSWw]*[BbcDEeFIiJLlmOoPpQRSWw]$/;
const COMMAND_END = /^(?:&&|\|\|?|;)$|;$/;

export function remoteCommandStart(command: string): number | undefined {
    const words = [...command.matchAll(WORD)];
    const ssh = words.findIndex(([word]) => SSH.test(word));
    const end = words.findIndex(([word]) => COMMAND_END.test(word));
    if (ssh === -1 || (end !== -1 && end < ssh)) {
        return undefined;
    }

    let hasHost = false;
    for (let i = ssh + 1; i < words.length; i++) {
        const [word] = words[i];
        if (word.startsWith('-')) {
            i += OPTION_WITH_VALUE.test(word) ? 1 : 0;
            continue;
        }
        if (hasHost) {
            return words[i].index;
        }
        hasHost = true;
    }

    return command.length;
}

function openQuote(text: string): '"' | "'" | '' {
    let quote: '"' | "'" | '' = '';
    for (let i = 0; i < text.length; i++) {
        const character = text[i];
        if (character === '\\' && quote !== "'") {
            i++;
            continue;
        }
        if (character !== '"' && character !== "'") {
            continue;
        }
        if (!quote) {
            quote = character;
        } else if (quote === character) {
            quote = '';
        }
    }

    return quote;
}

export function quoteForRemote(value: string, textBefore: string): string {
    switch (openQuote(textBefore)) {
        case "'":
            return escapeInSingleQuotes(value);
        case '"':
            return escapeInDoubleQuotes(value);
        default:
            return posixWord(value);
    }
}
