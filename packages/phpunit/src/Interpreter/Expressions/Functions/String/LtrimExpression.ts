import { StringFunctionExpression } from './StringFunctionExpression';
import { trimLeft } from './trimmedCharacters';

export const ltrimExpression = new StringFunctionExpression('ltrim', trimLeft);
