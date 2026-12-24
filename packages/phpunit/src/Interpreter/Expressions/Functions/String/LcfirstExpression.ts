import { StringFunctionExpression } from './StringFunctionExpression';

export const lcfirstExpression = new StringFunctionExpression(
    'lcfirst',
    (text) => text.charAt(0).toLowerCase() + text.slice(1),
);
