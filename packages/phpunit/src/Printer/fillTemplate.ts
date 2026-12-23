const PLACEHOLDER = /\{(\w+(?::\w+)?)\}/;
const PLACEHOLDERS = new RegExp(PLACEHOLDER, 'g');

export type TemplateValues = Record<string, string | undefined>;

export const hasPlaceholder = (template: string): boolean => PLACEHOLDER.test(template);

export const fillTemplate = (template: string, values: TemplateValues): string =>
    template.replace(PLACEHOLDERS, (_placeholder, name: string) => values[name] ?? '');
