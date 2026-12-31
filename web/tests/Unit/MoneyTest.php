<?php

namespace Tests\Unit;

use App\Support\Money;
use PHPUnit\Framework\TestCase;

class MoneyTest extends TestCase
{
    /** @return array<string, mixed> */
    private function vectors(): array
    {
        return json_decode((string) file_get_contents(__DIR__.'/../../../packages/shared/fixtures/money-vectors.json'), true, flags: JSON_THROW_ON_ERROR);
    }

    public function test_rounding_matches_shared_vectors(): void
    {
        $v = $this->vectors();
        foreach ($v['divRound'] as [$n, $d, $want]) {
            $this->assertSame($want, Money::divRound($n, $d), "{$n}/{$d}");
        }
        foreach ($v['timesQty'] as [$p, $q, $want]) {
            $this->assertSame($want, Money::of($p)->timesQty($q)->minor, "{$p}x{$q}");
        }
        foreach ($v['percent'] as [$a, $bp, $want]) {
            $this->assertSame($want, Money::of($a)->percent($bp)->minor);
        }
        foreach ($v['inclusiveTax'] as [$a, $bp, $want]) {
            $this->assertSame($want, Money::of($a)->inclusiveTax($bp)->minor);
        }
        foreach ($v['parse'] as [$s, $want]) {
            $this->assertSame($want, Money::parse($s)->minor);
        }
    }

    public function test_allocation_always_sums_to_the_whole(): void
    {
        foreach ($this->vectors()['allocate'] as [$amount, $weights, $want]) {
            $parts = array_map(fn (Money $m) => $m->minor, Money::of($amount)->allocate($weights));
            $this->assertSame($want, $parts);
            $this->assertSame($amount, array_sum($parts));
        }
    }

    public function test_parse_refuses_sub_cent_amounts(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        Money::parse('1.234');
    }
}
