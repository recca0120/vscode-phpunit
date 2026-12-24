<?php

namespace Regressions;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Repeat;
use PHPUnit\Framework\Attributes\Retry;
use PHPUnit\Framework\TestCase;

class RepeatedTest extends TestCase
{
    #[Repeat(2)]
    public function test_repeat_passes(): void
    {
        $this->assertTrue(true);
    }

    #[Repeat(2)]
    public function test_repeat_fails(): void
    {
        $this->assertTrue(false, 'repeat failed');
    }

    #[Repeat(2)]
    public function test_repeat_skipped(): void
    {
        $this->markTestSkipped('later');
    }

    #[Retry(2)]
    public function test_retry_fails(): void
    {
        $this->assertTrue(false, 'retry failed');
    }

    /** @dataProvider rows */
    #[DataProvider('rows')]
    #[Repeat(2)]
    public function test_repeat_rows(int $number): void
    {
        $this->assertSame(1, $number, 'row failed');
    }

    public static function rows(): array
    {
        return ['one' => [1], 'two' => [2]];
    }
}
