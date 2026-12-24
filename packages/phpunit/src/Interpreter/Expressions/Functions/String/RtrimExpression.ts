import { StringFunctionExpression } from './StringFunctionExpression';
import { trimRight } from './trimmedCharacters';

export const rtrimExpression = new StringFunctionExpression('rtrim', trimRight);
