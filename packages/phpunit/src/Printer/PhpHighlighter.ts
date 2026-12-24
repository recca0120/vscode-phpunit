import type { AnsiStyle } from './AnsiStyle';

type Color = 'comment' | 'string' | 'keyword' | 'variable';
type Rule = { pattern: RegExp; color: Color };

const KEYWORDS = `
    abstract array as break callable case catch class clone const continue declare default
    do echo else elseif empty enddeclare endfor endforeach endif endswitch endwhile enum
    extends final finally fn for foreach function global goto if implements include
    include_once instanceof insteadof interface isset list match namespace new null print
    private protected public readonly require require_once return self static switch throw
    trait try unset use var void while yield
`;

const CONTINUED_COMMENT: Rule = { pattern: /\s*\*(?!\s*\$)(?!\s*\d).*/y, color: 'comment' };

const RULES: Rule[] = [
    { pattern: /(?:\/\/|#).*/y, color: 'comment' },
    { pattern: /\/\*.*?(?:\*\/|$)/y, color: 'comment' },
    { pattern: /'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"/y, color: 'string' },
    {
        pattern: new RegExp(`(?:${KEYWORDS.trim().split(/\s+/).join('|')})\\b`, 'y'),
        color: 'keyword',
    },
    { pattern: /\$[a-zA-Z_]\w*/y, color: 'variable' },
    { pattern: /\d+(?:\.\d+)?/y, color: 'variable' },
];

export class PhpHighlighter {
    constructor(private readonly style: AnsiStyle) {}

    highlight(line: string): string {
        const codeStart = line.length - line.trimStart().length;
        let highlighted = '';
        let position = 0;
        while (position < line.length) {
            const rules = position <= codeStart ? [CONTINUED_COMMENT, ...RULES] : RULES;
            const { text, color } = this.readNext(line, position, rules);
            highlighted += color ? this.style[color](text) : text;
            position += text.length;
        }

        return highlighted;
    }

    private readNext(
        line: string,
        position: number,
        rules: Rule[],
    ): { text: string; color?: Color } {
        for (const { pattern, color } of rules) {
            pattern.lastIndex = position;
            const text = pattern.exec(line)?.[0];
            if (text) {
                return { text, color };
            }
        }

        return { text: line[position] };
    }
}
