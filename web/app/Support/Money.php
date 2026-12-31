<?php

namespace App\Support;

use InvalidArgumentException;

/**
 * Exact money in integer minor units (cents). Rule 4: every rounding in the
 * system goes through Money::divRound(), half away from zero. The TypeScript
 * twin is packages/shared/src/money.ts; both are checked against
 * packages/shared/fixtures/money-vectors.json.
 */
final readonly class Money
{
    public function __construct(public int $minor) {}

    public static function of(int $minor): self
    {
        return new self($minor);
    }

    /** "1234.5" -> 123450. Rejects more than two decimals rather than guessing. */
    public static function parse(string $decimal): self
    {
        if (! preg_match('/^(-)?(\d+)(?:\.(\d{1,2}))?$/', trim($decimal), $m)) {
            throw new InvalidArgumentException("Invalid money amount: {$decimal}");
        }
        $minor = (int) $m[2] * 100 + (int) str_pad($m[3] ?? '0', 2, '0');

        return new self($m[1] === '-' ? -$minor : $minor);
    }

    /** Integer division rounded half away from zero. The one shared rounding rule. */
    public static function divRound(int $numerator, int $denominator): int
    {
        if ($denominator === 0) {
            throw new InvalidArgumentException('Division by zero');
        }
        if ($denominator < 0) {
            [$numerator, $denominator] = [-$numerator, -$denominator];
        }
        $q = intdiv(abs($numerator), $denominator);
        $r = abs($numerator) % $denominator;
        if ($r * 2 >= $denominator) {
            $q++;
        }

        return $numerator < 0 ? -$q : $q;
    }

    public function add(self $other): self
    {
        return new self($this->minor + $other->minor);
    }

    public function sub(self $other): self
    {
        return new self($this->minor - $other->minor);
    }

    /** Unit price times quantity in thousandths. */
    public function timesQty(int $qtyMilli): self
    {
        return new self(self::divRound($this->minor * $qtyMilli, 1000));
    }

    /** Share in basis points (1250 = 12.5%). */
    public function percent(int $basisPoints): self
    {
        return new self(self::divRound($this->minor * $basisPoints, 10000));
    }

    /**
     * Tax contained in a tax-inclusive amount: amount * rate / (1 + rate).
     */
    public function inclusiveTax(int $rateBp): self
    {
        return new self(self::divRound($this->minor * $rateBp, 10000 + $rateBp));
    }

    /**
     * Split into parts by weight; remainders go to the first parts, so the
     * parts always add back up to the whole.
     *
     * @param  list<int>  $weights
     * @return list<self>
     */
    public function allocate(array $weights): array
    {
        $total = array_sum($weights);
        if ($total <= 0) {
            throw new InvalidArgumentException('Weights must sum to a positive number');
        }
        $parts = [];
        $allocated = 0;
        foreach ($weights as $w) {
            $share = intdiv($this->minor * $w, $total);
            $parts[] = $share;
            $allocated += $share;
        }
        $remainder = $this->minor - $allocated;
        $step = $remainder >= 0 ? 1 : -1;
        for ($i = 0; $remainder !== 0; $i++, $remainder -= $step) {
            $parts[$i % count($parts)] += $step;
        }

        return array_map(fn (int $p) => new self($p), array_values($parts));
    }

    public function format(): string
    {
        $sign = $this->minor < 0 ? '-' : '';
        $abs = abs($this->minor);

        return sprintf('%s%s.%02d', $sign, number_format(intdiv($abs, 100)), $abs % 100);
    }
}
