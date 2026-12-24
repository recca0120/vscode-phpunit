<?php

namespace Regressions;

use PHPUnit\Framework\TestCase;

class FailingClassTest extends TestCase
{
    public static function setUpBeforeClass(): void
    {
        throw new \RuntimeException('no database');
    }

    public function test_one(): void
    {
        $this->assertTrue(true);
    }
}
