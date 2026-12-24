import { StringFunctionExpression } from './StringFunctionExpression';

export const ucfirstExpression = new StringFunctionExpression(
    'ucfirst',
    (text) => text.charAt(0).toUpperCase() + text.slice(1),
);
