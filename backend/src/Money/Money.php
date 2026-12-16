<?php

declare(strict_types=1);

namespace App\Money;

use InvalidArgumentException;

/**
 * Immutable integer-paise Money value object (zero floating-point arithmetic).
 */
final class Money
{
    private function __construct(public readonly int $paise)
    {
    }

    public static function ofPaise(int $paise): self
    {
        return new self($paise);
    }

    public static function zero(): self
    {
        return new self(0);
    }

    public static function fromRupeesString(string $rupees): self
    {
        return new self(PaiseConverter::fromDecimalString($rupees));
    }

    public function add(self $other): self
    {
        return new self($this->paise + $other->paise);
    }

    public function subtract(self $other): self
    {
        return new self($this->paise - $other->paise);
    }

    public function negate(): self
    {
        return new self(-$this->paise);
    }

    public function isZero(): bool
    {
        return $this->paise === 0;
    }

    public function isPositive(): bool
    {
        return $this->paise > 0;
    }

    public function isNegative(): bool
    {
        return $this->paise < 0;
    }

    public function equals(self $other): bool
    {
        return $this->paise === $other->paise;
    }

    /**
     * Multiply integer paise by basis points (10000 = 100.00%, 5000 = 50.00%)
     * with integer half-up rounding once per line item.
     */
    public function multiplyBasisPoints(int $basisPoints): self
    {
        if ($basisPoints < 0) {
            throw new InvalidArgumentException('Basis points must be non-negative.');
        }
        if ($this->paise === 0 || $basisPoints === 0) {
            return self::zero();
        }

        $negative = $this->paise < 0;
        $absPaise = $negative ? -$this->paise : $this->paise;
        $scaled = $absPaise * $basisPoints;
        $rounded = intdiv($scaled + 5000, 10000);

        return new self($negative ? -$rounded : $rounded);
    }

    /**
     * Format as decimal rupees string ("123.45") without float casting.
     */
    public function toDecimalString(): string
    {
        $negative = $this->paise < 0;
        $abs = $negative ? -$this->paise : $this->paise;
        $whole = intdiv($abs, 100);
        $rem = $abs % 100;

        return sprintf('%s%d.%02d', $negative ? '-' : '', $whole, $rem);
    }
}
