<?php

namespace Tests\Feature\Accounting;

use App\Domain\Accounting\ChartOfAccounts as C;
use App\Domain\Accounting\InvalidPosting;
use App\Domain\Accounting\JournalPoster;
use App\Domain\Accounting\PostingLine as L;
use App\Domain\Accounting\TrialBalance;
use App\Models\Business;
use App\Models\FiscalPeriod;
use App\Models\JournalEntry;
use App\Models\JournalLine;
use Illuminate\Foundation\Testing\RefreshDatabase;
use LogicException;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class JournalPosterTest extends TestCase
{
    use RefreshDatabase;

    private Business $business;

    protected function setUp(): void
    {
        parent::setUp();
        [$this->business] = $this->makeBusiness();
    }

    private function poster(): JournalPoster
    {
        return app(JournalPoster::class);
    }

    /** A cash sale of 1,180.00 incl. 18% VAT, cost 600.00, with a 20.00 discount. */
    private function saleLines(): array
    {
        return [
            L::debit(C::CASH, 116000),
            L::debit(C::DISCOUNTS, 2000),
            L::credit(C::SALES, 100000),
            L::credit(C::TAX_PAYABLE, 18000),
            L::debit(C::COGS, 60000),
            L::credit(C::INVENTORY, 60000),
        ];
    }

    public function test_balanced_entry_posts_with_sequential_numbers(): void
    {
        $this->as($this->business, function () {
            $e1 = $this->poster()->post(now(), $this->saleLines(), 'sale-1', sourceType: 'sale');
            $e2 = $this->poster()->post(now(), $this->saleLines(), 'sale-2', sourceType: 'sale');
            $this->assertSame([1, 2], [$e1->number, $e2->number]);
            $this->assertCount(6, $e1->lines);
            $this->assertTrue(app(TrialBalance::class)->compute()['balanced']);
        });
    }

    public function test_retry_does_not_post_twice(): void
    {
        $this->as($this->business, function () {
            $this->poster()->post(now(), $this->saleLines(), 'sale-1');
            $this->poster()->post(now(), $this->saleLines(), 'sale-1');
            $this->assertSame(1, JournalEntry::query()->count());
        });
    }

    /** @return array<string, array{0: list<L>, 1?: string}> */
    public static function invalidEntries(): array
    {
        return [
            'unbalanced' => [[L::debit(C::CASH, 100), L::credit(C::SALES, 99)]],
            'one line' => [[L::debit(C::CASH, 100)]],
            'both sides on a line' => [[new L(C::CASH, 100, 100), L::credit(C::SALES, 0)]],
            'negative amount' => [[L::debit(C::CASH, -100), L::credit(C::SALES, -100)]],
            'unknown account' => [[L::debit('9999', 100), L::credit(C::SALES, 100)]],
        ];
    }

    /** @dataProvider invalidEntries */
    #[DataProvider('invalidEntries')]
    public function test_invalid_entries_are_refused(array $lines): void
    {
        $this->as($this->business, function () use ($lines) {
            $this->expectException(InvalidPosting::class);
            $this->poster()->post(now(), $lines, 'bad');
        });
    }

    public function test_future_dates_and_closed_periods_are_refused(): void
    {
        $this->as($this->business, function () {
            try {
                $this->poster()->post(now()->addDay(), $this->saleLines(), 'f');
                $this->fail('future date accepted');
            } catch (InvalidPosting) {
            }

            FiscalPeriod::query()->create(['starts_on' => now()->subMonth()->startOfMonth(), 'ends_on' => now()->subMonth()->endOfMonth(), 'closed_at' => now()]);
            $this->expectException(InvalidPosting::class);
            $this->poster()->post(now()->subMonth()->startOfMonth()->addDays(3), $this->saleLines(), 'closed');
        });
    }

    public function test_reversal_mirrors_the_entry_once(): void
    {
        $this->as($this->business, function () {
            $entry = $this->poster()->post(now(), $this->saleLines(), 'sale-1');
            $rev = $this->poster()->reverse($entry, now());

            $this->assertSame($entry->id, $rev->reverses_entry_id);
            $net = JournalLine::query()->selectRaw('SUM(debit_minor) - SUM(credit_minor) as net, account_id')->groupBy('account_id')->get();
            $this->assertTrue($net->every(fn ($r) => (int) $r->net === 0));

            $this->expectException(InvalidPosting::class);
            $this->poster()->reverse($entry, now());
        });
    }

    public function test_entries_are_append_only(): void
    {
        $this->as($this->business, function () {
            $entry = $this->poster()->post(now(), $this->saleLines(), 'sale-1');
            $this->expectException(LogicException::class);
            $entry->update(['memo' => 'edited']);
        });
    }
}
