<?php

namespace Regressions;

use PHPUnit\Framework\TestCase;

class SkippedClassTest extends TestCase
{
    public static function setUpBeforeClass(): void
    {
        self::markTestSkipped('no database');
    }

    public function test_one(): void
    {
        $this->assertTrue(true);
    }
}
