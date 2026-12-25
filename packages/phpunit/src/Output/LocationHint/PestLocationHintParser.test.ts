import { describe, expect, it } from 'vitest';
import { PestLocationHintParser } from './PestLocationHintParser';

describe('PestLocationHintParser', () => {
    const parser = new PestLocationHintParser();

    describe('parse with namespaced describe block (::class)', () => {
        it.each([
            [
                'pest_qn://tests/Unit/PlaylistServiceTests.php::`Foo\\Services\\PlaylistService` → it does something',
                'it does something',
                'tests/Unit/PlaylistServiceTests.php::`Foo\\Services\\PlaylistService` → it does something',
            ],
        ])('parse(%j, %j) → id: %s', (locationHint, name, expectedId) => {
            const result = parser.parse(locationHint, name);
            expect(result.id).toBe(expectedId);
        });
    });

    describe('parse v2 evaluable testSuiteStarted', () => {
        it.each([
            [
                'file:///path/to/tests/Unit/DatasetTest.php',
                'Users\\path\\to\\tests\\Unit\\DatasetTest::__pest_evaluable_it_adds_numbers',
                'tests/Unit/DatasetTest.php::it adds numbers',
            ],
            [
                'file:///path/to/tests/Unit/DatasetTest.php',
                'Users\\path\\to\\tests\\Unit\\DatasetTest::__pest_evaluable_it_validates_emails',
                'tests/Unit/DatasetTest.php::it validates emails',
            ],
            [
                'file:///path/to/tests/Unit/DatasetTest.php',
                'Users\\path\\to\\tests\\Unit\\DatasetTest::__pest_evaluable_it_business_closed',
                'tests/Unit/DatasetTest.php::it business closed',
            ],
            [
                'file:///path/to/tests/Unit/SampleTests.php',
                'Users\\path\\to\\tests\\Unit\\SampleTests::__pest_evaluable__something__\u2192_it_should_detect_OK_but_does_not',
                'tests/Unit/SampleTests.php::`something` \u2192 it should detect OK but does not',
            ],
        ])('parse(%j, %j) → id: %s', (locationHint, name, expectedId) => {
            const result = parser.parse(locationHint, name);
            expect(result.id).toBe(expectedId);
        });
    });
});
