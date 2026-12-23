const PLAIN_WORD = /^[\w@%+=:,./-]+$/;
const isWindows = process.platform === 'win32';

export function posixWord(value: string): string {
    return PLAIN_WORD.test(value) ? value : `'${value.replace(/'/g, `'\\''`)}'`;
}

function windowsWord(value: string): string {
    if (/^[\w@+=:,./\\-]+$/.test(value)) {
        return value;
    }

    return `"${value.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1')}"`;
}

export const shellWord = isWindows ? windowsWord : posixWord;

export function escapeInQuotes(value: string, quote: '"' | "'"): string {
    if (quote === "'") {
        return value.replace(/'/g, `'\\''`);
    }

    return value.replace(isWindows ? /"/g : /["\\$`]/g, '\\$&');
}
