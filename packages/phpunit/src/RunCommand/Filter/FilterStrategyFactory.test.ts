import { describe, expect, it } from 'vitest';
import { type TestDefinition, TestType } from '../../types';
import { FilterStrategyFactory } from './FilterStrategyFactory';

describe('FilterStrategyFactory', () => {
    it('workspace type returns empty filter (run all tests)', () => {
        const testDef: TestDefinition = {
            type: TestType.workspace,
            id: 'folder:file:///path/to/workspace',
            label: 'my-workspace',
        };

        const filter = FilterStrategyFactory.create(testDef).filter();

        expect(filter).toBe('');
    });

    it('namespace with namespace field uses --filter', () => {
        const testDef: TestDefinition = {
            type: TestType.namespace,
            id: 'ns:Recca0120\\VSCode',
            label: 'Recca0120\\VSCode',
            namespace: 'Recca0120\\VSCode',
        };

        const filter = FilterStrategyFactory.create(testDef).filter();

        expect(filter).toContain('--filter=');
        expect(filter).toContain('Recca0120\\\\VSCode');
    });

    it('testsuite type uses --testsuite', () => {
        const testDef: TestDefinition = {
            type: TestType.testsuite,
            id: 'testsuite:Unit',
            label: 'Unit',
            testsuite: 'Unit',
        };

        const filter = FilterStrategyFactory.create(testDef).filter();

        expect(filter).toBe('--testsuite=Unit');
    });

    it('class type uses file path', () => {
        const testDef: TestDefinition = {
            type: TestType.class,
            id: 'Recca0120\\VSCode\\Tests\\ExampleTest',
            label: 'ExampleTest',
            classFQN: 'Recca0120\\VSCode\\Tests\\ExampleTest',
            file: '/path/to/ExampleTest.php',
        };

        const filter = FilterStrategyFactory.create(testDef).filter();

        expect(filter).toContain('/path/to/ExampleTest.php');
        expect(filter).not.toContain('--filter=');
    });

    it('class type with single group uses --group', () => {
        const testDef: TestDefinition = {
            type: TestType.class,
            id: 'App\\Tests\\Command\\DbCommandTest',
            label: 'DbCommandTest',
            classFQN: 'App\\Tests\\Command\\DbCommandTest',
            file: '/path/to/DbCommandTest.php',
            annotations: { group: ['command'] },
        };

        const filter = FilterStrategyFactory.create(testDef).filter();

        expect(filter).toBe('--group=command /path/to/DbCommandTest.php');
    });

    it('class type with multiple groups repeats --group for each group (#432)', () => {
        const testDef: TestDefinition = {
            type: TestType.class,
            id: 'App\\Tests\\Command\\DbCommandTest',
            label: 'DbCommandTest',
            classFQN: 'App\\Tests\\Command\\DbCommandTest',
            file: '/path/to/DbCommandTest.php',
            annotations: { group: ['command', 'use-db'] },
        };

        const filter = FilterStrategyFactory.create(testDef).filter();

        expect(filter).toBe('--group=command --group=use-db /path/to/DbCommandTest.php');
    });

    it('method type uses --filter with method name', () => {
        const testDef: TestDefinition = {
            type: TestType.method,
            id: 'Recca0120\\VSCode\\Tests\\ExampleTest::test_passed',
            label: 'test_passed',
            classFQN: 'Recca0120\\VSCode\\Tests\\ExampleTest',
            methodName: 'test_passed',
            file: '/path/to/ExampleTest.php',
        };

        const filter = FilterStrategyFactory.create(testDef).filter();

        expect(filter).toContain('--filter=');
        expect(filter).toContain('test_passed');
    });

    it('dataset type with named key uses --filter with data set label', () => {
        const testDef: TestDefinition = {
            type: TestType.dataset,
            id: 'Tests\\DataProviderAttributeTest::testAttributeProvider with data set "two plus three"',
            label: 'with data set "two plus three"',
            classFQN: 'Tests\\DataProviderAttributeTest',
            methodName: 'testAttributeProvider',
            file: '/path/to/DataProviderAttributeTest.php',
        };

        const filter = FilterStrategyFactory.create(testDef).filter();

        expect(filter).toBe(
            `--filter='/^.*::(testAttributeProvider with data set "two plus three")$/' %2Fpath%2Fto%2FDataProviderAttributeTest.php`,
        );
    });

    it('dataset type with numeric index uses --filter with data set index', () => {
        const testDef: TestDefinition = {
            type: TestType.dataset,
            id: 'Tests\\DataProviderAttributeTest::testAttributeProvider with data set #0',
            label: 'with data set #0',
            classFQN: 'Tests\\DataProviderAttributeTest',
            methodName: 'testAttributeProvider',
            file: '/path/to/DataProviderAttributeTest.php',
        };

        const filter = FilterStrategyFactory.create(testDef).filter();

        expect(filter).toBe(
            `--filter='/^.*::(testAttributeProvider with data set #0)$/' %2Fpath%2Fto%2FDataProviderAttributeTest.php`,
        );
    });

    it('pest dataset with named key uses teamcity id format', () => {
        const testDef: TestDefinition = {
            type: TestType.dataset,
            id: 'tests/Unit/DatasetTest.php::it adds numbers with data set "dataset "one plus one""',
            label: 'with dataset "one plus one"',
            classFQN: 'P\\Tests\\Unit\\DatasetTest',
            methodName: 'it adds numbers',
            file: '/path/to/tests/Unit/DatasetTest.php',
        };

        const filter = FilterStrategyFactory.create(testDef).filter();

        expect(filter).toBe(
            `--filter='/^.*::(it adds numbers with data set "dataset "one plus one"")$/' %2Fpath%2Fto%2Ftests%2FUnit%2FDatasetTest.php`,
        );
    });

    it('pest dataset with scalar value escapes parentheses and quotes', () => {
        const testDef: TestDefinition = {
            type: TestType.dataset,
            id: `tests/Unit/DatasetTest.php::it business closed with data set "('Office') / ('Saturday')"`,
            label: `with ('Office') / ('Saturday')`,
            classFQN: 'P\\Tests\\Unit\\DatasetTest',
            methodName: 'it business closed',
            file: '/path/to/tests/Unit/DatasetTest.php',
        };

        const filter = FilterStrategyFactory.create(testDef).filter();

        expect(filter).toBe(
            `--filter='/^.*::(it business closed with data set "\\(\\'Office\\'\\) \\/ \\(\\'Saturday\\'\\)")$/' %2Fpath%2Fto%2Ftests%2FUnit%2FDatasetTest.php`,
        );
    });

    it('pest dataset with @ in value escapes dot in email', () => {
        const testDef: TestDefinition = {
            type: TestType.dataset,
            id: `tests/Unit/DatasetTest.php::it validates emails with data set "('alice@example.com')"`,
            label: `with ('alice@example.com')`,
            classFQN: 'P\\Tests\\Unit\\DatasetTest',
            methodName: 'it validates emails',
            file: '/path/to/tests/Unit/DatasetTest.php',
        };

        const filter = FilterStrategyFactory.create(testDef).filter();

        expect(filter).toBe(
            `--filter='/^.*::(it validates emails with data set "\\(\\'alice@example\\.com\\'\\)")$/' %2Fpath%2Fto%2Ftests%2FUnit%2FDatasetTest.php`,
        );
    });

    it('method type trims trailing whitespace from methodName', () => {
        const testDef: TestDefinition = {
            type: TestType.method,
            id: 'tests/Unit/ExampleTest.php::it has trailing space ',
            label: 'it has trailing space ',
            classFQN: 'P\\Tests\\Unit\\ExampleTest',
            methodName: 'it has trailing space ',
            file: '/path/to/tests/Unit/ExampleTest.php',
        };

        const filter = FilterStrategyFactory.create(testDef).filter();

        expect(filter).toBe(
            `--filter="/^.*::(it has trailing space)(( with (data set )?.*)?)?$/" %2Fpath%2Fto%2Ftests%2FUnit%2FExampleTest.php`,
        );
    });

    it('pest dataset with apostrophe in method name', () => {
        const testDef: TestDefinition = {
            type: TestType.dataset,
            id: `tests/Unit/ExampleTest.php::it has user's email with data set "('enunomaduro@gmail.com')"`,
            label: `with ('enunomaduro@gmail.com')`,
            classFQN: 'P\\Tests\\Unit\\ExampleTest',
            methodName: `it has user's email`,
            file: '/path/to/tests/Unit/ExampleTest.php',
        };

        const filter = FilterStrategyFactory.create(testDef).filter();

        expect(filter).toBe(
            `--filter='/^.*::(it has user\\'s email with data set "\\(\\'enunomaduro@gmail\\.com\\'\\)")$/' %2Fpath%2Fto%2Ftests%2FUnit%2FExampleTest.php`,
        );
    });

    it.each([
        [
            TestType.method,
            'it divides a/b',
            '--filter="/^.*::(it divides a\\/b)(( with (data set )?.*)?)?$/" %2Fpath%2Fto%2FSlashTest.php',
        ],
        [
            TestType.describe,
            '`and/or`',
            '--filter="/^.*::(`and\\/or`.*)(( with (data set )?.*)?)?$/" %2Fpath%2Fto%2FSlashTest.php',
        ],
        [
            TestType.dataset,
            'it halves 1/2',
            `--filter='/^.*::(it halves 1\\/2 with data set "\\(1\\)")$/' %2Fpath%2Fto%2FSlashTest.php`,
        ],
    ])('%s type escapes the slash in %s', (type, methodName, expected) => {
        const dataset = type === TestType.dataset ? ' with data set "(1)"' : '';
        const testDef: TestDefinition = {
            type,
            id: `tests/Unit/SlashTest.php::${methodName}${dataset}`,
            label: methodName,
            classFQN: 'P\\Tests\\Unit\\SlashTest',
            methodName,
            file: '/path/to/SlashTest.php',
        };

        expect(FilterStrategyFactory.create(testDef).filter()).toBe(expected);
    });
});
