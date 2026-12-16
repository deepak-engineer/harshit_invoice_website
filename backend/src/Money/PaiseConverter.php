<?php

declare(strict_types=1);

namespace App\Money;

use InvalidArgumentException;

/**
 * Exact integer-paise string conversion with zero floating-point math.
 */
final class PaiseConverter
{
    public static function fromDecimalString(string|int|null $decimal): int
    {
        if ($decimal === null || $decimal === '') {
            return 0;
        }
        if (is_int($decimal)) {
            return $decimal * 100;
        }

        $trimmed = trim($decimal);
        if (!preg_match('/^(-)?(\d+)(?:\.(\d+))?$/', $trimmed, $m)) {
            throw new InvalidArgumentException("Invalid decimal monetary value: {$decimal}");
        }

        $negative = $m[1] === '-';
        $whole = (int)$m[2];
        $fracRaw = $m[3] ?? '';
        $fracPadded = str_pad(substr($fracRaw, 0, 2), 2, '0', STR_PAD_RIGHT);
        $cents = (int)$fracPadded;

        // Round half-up if >2 decimal digits existed in legacy DECIMAL columns
        if (strlen($fracRaw) > 2 && (int)$fracRaw[2] >= 5) {
            $cents += 1;
        }

        $total = ($whole * 100) + $cents;
        return $negative ? -$total : $total;
    }

    public static function toDecimalString(int $paise): string
    {
        $negative = $paise < 0;
        $abs = abs($paise);
        $whole = intdiv($abs, 100);
        $cents = $abs % 100;
        return sprintf('%s%d.%02d', $negative ? '-' : '', $whole, $cents);
    }
}
