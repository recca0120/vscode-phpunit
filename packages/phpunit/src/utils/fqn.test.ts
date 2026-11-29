import { describe, expect, it } from 'vitest';
import { fqnToPath, splitFQN, stripPestPrefix } from './fqn';

describe('fqn', () => {
    describe('splitFQN', () => {
        it('should split namespace and class', () => {
            expect(splitFQN('App\\Tests\\Unit\\MyTest')).toEqual({
                namespace: 'App\\Tests\\Unit',
                className: 'MyTest',
            });
        });

        it('should handle no namespace', () => {
            expect(splitFQN('MyTest')).toEqual({ namespace: '', className: 'MyTest' });
        });
    });

    describe('fqnToPath', () => {
        it('turns the namespace separators into path separators', () => {
            expect(fqnToPath('Tests\\Unit\\ExampleTest')).toBe('Tests/Unit/ExampleTest');
        });
    });

    describe('stripPestPrefix', () => {
        it('drops the P namespace Pest puts before the classes it generates', () => {
            expect(stripPestPrefix('P\\Tests\\Unit\\ExampleTest')).toBe('Tests\\Unit\\ExampleTest');
        });

        it('keeps a class name that only starts with P', () => {
            expect(stripPestPrefix('PaymentTest')).toBe('PaymentTest');
            expect(stripPestPrefix('Tests\\P\\ExampleTest')).toBe('Tests\\P\\ExampleTest');
        });
    });
});
