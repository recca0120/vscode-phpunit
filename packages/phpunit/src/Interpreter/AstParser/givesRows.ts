const GIVES_ROWS = /\b(?:return|yield)\b/i;

export const givesRows = (methodBody: string): boolean => GIVES_ROWS.test(methodBody);
