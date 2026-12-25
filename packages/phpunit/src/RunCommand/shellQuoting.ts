const PLAIN_POSIX_WORD = /^[\w@%+=:,./-]+$/;
const PLAIN_WINDOWS_WORD = /^[\w@+=:,./\\-]+$/;
const isWindows = process.platform === 'win32';

export function posixWord(value: string): string {
    return PLAIN_POSIX_WORD.test(value) ? value : `'${escapeInSingleQuotes(value)}'`;
}

function windowsWord(value: string): string {
    if (PLAIN_WINDOWS_WORD.test(value)) {
        return value;
    }

    return `"${escapeInWindowsQuotes(value).replace(/(\\+)$/, '$1$1')}"`;
}

export function escapeInSingleQuotes(value: string): string {
    return value.replace(/'/g, `'\\''`);
}

export function escapeInDoubleQuotes(value: string): string {
    return value.replace(/["\\$`]/g, '\\$&');
}

function escapeInWindowsQuotes(value: string) {
    return value.replace(/(\\*)(["%])/g, (_, backslashes: string, symbol: string) => {
        const escaped = symbol === '"' ? '\\^"' : '^%';

        return `${backslashes}${backslashes}"${escaped}"`;
    });
}

export const shellWord = isWindows ? windowsWord : posixWord;

export const isShellQuote = (character: string) =>
    character === '"' || (character === "'" && !isWindows);

export function escapeInQuotes(value: string, quote: '"' | "'"): string {
    if (quote === "'") {
        return escapeInSingleQuotes(value);
    }

    return isWindows ? escapeInWindowsQuotes(value) : escapeInDoubleQuotes(value);
}
