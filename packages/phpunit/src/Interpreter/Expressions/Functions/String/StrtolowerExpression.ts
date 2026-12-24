import { StringFunctionExpression } from './StringFunctionExpression';

export const strtolowerExpression = new StringFunctionExpression('strtolower', (text) =>
    text.toLowerCase(),
);
