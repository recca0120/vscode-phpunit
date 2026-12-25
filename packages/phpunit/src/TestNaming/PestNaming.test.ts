import { describe, expect, it } from 'vitest';
import { TestType } from '../types';
import { PestNaming } from './PestNaming';

describe('PestNaming', () => {
    const naming = new PestNaming();

    describe('uniqueId', () => {
        it('test /** with comment */ should do', () => {
            const type = TestType.method;
            const className = 'P\\Tests\\Unit\\ExampleTest';
            const methodName = 'test /** with comment */ should do';
            const classFQN = className;

            const expected = 'tests/Unit/ExampleTest.php::test /** with comment */ should do';
            expect(naming.uniqueId({ type, classFQN, methodName })).toEqual(expected);
        });

        it('ensures the given closures reports the correct class name and suggests the [pest()] function', () => {
            const type = TestType.method;
            const className = 'P\\Tests\\Unit\\ExampleTest';
            const methodName =
                'ensures the given closures reports the correct class name and suggests the [pest()] function';
            const classFQN = className;

            const expected =
                'tests/Unit/ExampleTest.php::ensures the given closures reports the correct class name and suggests the [pest()] function';
            expect(naming.uniqueId({ type, classFQN, methodName })).toEqual(expected);
        });
    });
});
