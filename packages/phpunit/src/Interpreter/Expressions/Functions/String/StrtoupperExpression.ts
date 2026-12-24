import { StringFunctionExpression } from './StringFunctionExpression';

export const strtoupperExpression = new StringFunctionExpression('strtoupper', (text) =>
    text.toUpperCase(),
);
