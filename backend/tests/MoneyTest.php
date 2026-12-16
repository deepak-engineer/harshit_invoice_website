<?php

declare(strict_types=1);

namespace Tests;

use App\Money\Money;
use InvalidArgumentException;
use PHPUnit\Framework\TestCase;

final class MoneyTest extends TestCase
{
    public function testBasicArithmeticAndFormattingWithoutFloats(): void
    {
        $a = Money::fromRupeesString('500.25');
        $b = Money::fromRupeesString('199.75');

        $this->assertSame(50025, $a->paise);
        $this->assertSame(19975, $b->paise);
        $this->assertSame(70000, $a->add($b)->paise);
        $this->assertSame('700.00', $a->add($b)->toDecimalString());
        $this->assertSame('-300.50', $b->subtract($a)->toDecimalString());
        $this->assertTrue(Money::zero()->isZero());
        $this->assertTrue($a->subtract($b)->isPositive());
        $this->assertTrue($b->subtract($a)->isNegative());
    }

    public function testOnePaisaHalfUpRoundingWithBasisPoints(): void
    {
        // Odd 1 paise at 50% (5000 bp) = 0.5 paise -> rounds half-up to 1 paise
        $this->assertSame(1, Money::ofPaise(1)->multiplyBasisPoints(5000)->paise);
        $this->assertSame(2, Money::ofPaise(3)->multiplyBasisPoints(5000)->paise);
        $this->assertSame(25001, Money::ofPaise(50001)->multiplyBasisPoints(5000)->paise);

        // Exact half-up boundary at .5000 (100 * 5050 / 10000 = 50.50 -> 51 paise)
        $this->assertSame(51, Money::ofPaise(100)->multiplyBasisPoints(5050)->paise);
        $this->assertSame(50, Money::ofPaise(100)->multiplyBasisPoints(5049)->paise);
        $this->assertSame(50, Money::ofPaise(100)->multiplyBasisPoints(5001)->paise);

        // Preserves sign cleanly
        $this->assertSame(-1, Money::ofPaise(-1)->multiplyBasisPoints(5000)->paise);
        $this->assertSame(0, Money::zero()->multiplyBasisPoints(5000)->paise);

        $this->expectException(InvalidArgumentException::class);
        Money::ofPaise(100)->multiplyBasisPoints(-1);
    }
}
