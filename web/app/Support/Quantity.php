<?php

namespace App\Support;

use InvalidArgumentException;

/** Quantities are integer thousandths of a unit (1.5 kg = 1500). */
final class Quantity
{
    /** "2.5" -> 2500. Rejects more than three decimals rather than guessing. */
    public static function parse(string $decimal): int
    {
        if (! preg_match('/^(-)?(\d+)(?:\.(\d{1,3}))?$/', trim($decimal), $m)) {
            throw new InvalidArgumentException("Invalid quantity: {$decimal}");
        }
        $milli = (int) $m[2] * 1000 + (int) str_pad($m[3] ?? '0', 3, '0');

        return $m[1] === '-' ? -$milli : $milli;
    }

    public static function format(int $milli): string
    {
        $sign = $milli < 0 ? '-' : '';
        $abs = abs($milli);
        $frac = rtrim(sprintf('%03d', $abs % 1000), '0');

        return $sign.intdiv($abs, 1000).($frac === '' ? '' : ".{$frac}");
    }
}
