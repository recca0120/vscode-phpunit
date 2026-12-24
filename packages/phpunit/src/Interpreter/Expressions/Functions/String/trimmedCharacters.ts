const DEFAULT_CHARACTERS = ' \n\r\t\v\0';
const RANGE_OR_CHARACTER = /(.)\.\.(.)|./gs;

function charactersIn(list: string): Set<string> {
    const characters = new Set<string>();
    for (const [character, first, last] of list.matchAll(RANGE_OR_CHARACTER)) {
        const start = (first ?? character).charCodeAt(0);
        const end = (last ?? character).charCodeAt(0);
        for (let code = start; code <= end; code++) {
            characters.add(String.fromCharCode(code));
        }
    }

    return characters;
}

export function trimLeft(text: string, list = DEFAULT_CHARACTERS): string {
    const characters = charactersIn(list);
    let start = 0;
    while (start < text.length && characters.has(text[start])) {
        start++;
    }

    return text.slice(start);
}

export function trimRight(text: string, list = DEFAULT_CHARACTERS): string {
    const characters = charactersIn(list);
    let end = text.length;
    while (end > 0 && characters.has(text[end - 1])) {
        end--;
    }

    return text.slice(0, end);
}
