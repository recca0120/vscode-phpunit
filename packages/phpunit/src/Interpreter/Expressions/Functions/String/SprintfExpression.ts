import type { AstNode, CallNode } from '../../../AstParser/AstNode';
import type { Context, Expression } from '../../Expression';

const SPECIFIER = /%(?:%|(?:(\d+)\$)?([-+0 ]*)(\d*)(?:\.(\d+))?([a-zA-Z]))/g;
const DEFAULT_DECIMALS = 6;

type Precision = number | undefined;

const formatters: Record<string, (value: string, precision: Precision) => string> = {
    d: (value) => String(Math.trunc(Number(value))),
    f: (value, precision = DEFAULT_DECIMALS) => Number(value).toFixed(precision),
    s: (value, precision) => value.slice(0, precision),
};

function pad(text: string, flags: string, width: number): string {
    if (flags.includes('-')) {
        return text.padEnd(width);
    }
    if (!flags.includes('0')) {
        return text.padStart(width);
    }
    const sign = /^[-+]/.exec(text)?.[0] ?? '';

    return sign + text.slice(sign.length).padStart(width - sign.length, '0');
}

function format(template: string, values: (string | undefined)[]): string | undefined {
    let next = 0;
    let isKnown = true;
    const text = template.replace(
        SPECIFIER,
        (specifier, position, flags, width, precision, type) => {
            if (specifier === '%%') {
                return '%';
            }
            const value = values[position ? Number(position) - 1 : next++];
            const formatter = formatters[type];
            if (value === undefined || !formatter) {
                isKnown = false;
                return specifier;
            }
            const formatted = formatter(value, precision && Number(precision));
            const needsPlus = type !== 's' && flags.includes('+') && !formatted.startsWith('-');

            return pad(needsPlus ? `+${formatted}` : formatted, flags, Number(width));
        },
    );

    return isKnown ? text : undefined;
}

class SprintfExpression implements Expression<string> {
    supports(node: AstNode): boolean {
        return node.kind === 'function_call_expression' && (node as CallNode).name === 'sprintf';
    }

    resolve(node: AstNode, context: Context): string | undefined {
        const args = (node as CallNode).arguments;
        const fmt = context.resolve(args[0]);
        if (typeof fmt !== 'string') {
            return undefined;
        }
        const rest = args.slice(1).map((arg) => {
            const v = context.resolve(arg);
            return v !== undefined ? String(v) : undefined;
        });
        return format(fmt, rest);
    }
}

export const sprintfExpression = new SprintfExpression();
