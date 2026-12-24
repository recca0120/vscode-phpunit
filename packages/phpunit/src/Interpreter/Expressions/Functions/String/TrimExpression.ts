import { StringFunctionExpression } from './StringFunctionExpression';
import { trimLeft, trimRight } from './trimmedCharacters';

export const trimExpression = new StringFunctionExpression('trim', (text, list) =>
    trimLeft(trimRight(text, list), list),
);
