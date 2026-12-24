<?php

namespace Regressions;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\DataProviderClosure;
use PHPUnit\Framework\TestCase;

final class ClosureTest extends TestCase
{
    #[DataProviderClosure(static function (): array {
        return ['closure' => [1], [2]];
    })]
    #[DataProvider('rows')]
    public function test_rows(int $number): void
    {
        $this->assertGreaterThan(0, $number);
    }

    public static function rows(): array
    {
        return ['method' => [1], [2]];
    }
}
