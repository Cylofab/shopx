<?php

namespace Tests\Feature\Stock;

use App\Domain\Stock\IdempotencyConflict;
use App\Domain\Stock\MovementKind;
use App\Domain\Stock\StockChange;
use App\Domain\Stock\StockLedger;
use App\Models\Business;
use App\Models\StockLevel;
use App\Models\StockMovement;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use LogicException;
use Tests\TestCase;

class StockLedgerTest extends TestCase
{
    use RefreshDatabase;

    private Business $business;

    protected function setUp(): void
    {
        parent::setUp();
        [$this->business] = $this->makeBusiness();
    }

    private function ledger(): StockLedger
    {
        return app(StockLedger::class);
    }

    public function test_average_cost_moves_with_receipts_and_not_with_sales(): void
    {
        $this->as($this->business, function () {
            $v = $this->makeVariant();
            $loc = $this->location()->id;
            $this->ledger()->record(new StockChange($v->id, $loc, 10_000, MovementKind::Opening, 'k1', unitCostMinor: 1000));
            $this->ledger()->record(new StockChange($v->id, $loc, 10_000, MovementKind::Receipt, 'k2', unitCostMinor: 2000));
            $sale = $this->ledger()->record(new StockChange($v->id, $loc, -5_000, MovementKind::Sale, 'k3'));

            $level = StockLevel::query()->firstOrFail();
            $this->assertSame(15_000, $level->on_hand_milli);
            $this->assertSame(1500, $level->avg_cost_minor);
            $this->assertSame(1500, $sale->unit_cost_minor);
            $this->assertSame(1500, $v->fresh()->avg_cost_minor);
        });
    }

    public function test_retry_with_same_key_applies_once(): void
    {
        $this->as($this->business, function () {
            $v = $this->makeVariant();
            $change = new StockChange($v->id, $this->location()->id, 3_000, MovementKind::Opening, 'same', unitCostMinor: 10);
            $first = $this->ledger()->record($change);
            $second = $this->ledger()->record($change);

            $this->assertSame($first->id, $second->id);
            $this->assertSame(1, StockMovement::query()->count());
            $this->assertSame(3_000, StockLevel::query()->value('on_hand_milli'));
        });
    }

    public function test_reusing_a_key_for_a_different_change_is_refused(): void
    {
        $this->as($this->business, function () {
            $v = $this->makeVariant();
            $loc = $this->location()->id;
            $this->ledger()->record(new StockChange($v->id, $loc, 3_000, MovementKind::Opening, 'k', unitCostMinor: 10));
            $this->expectException(IdempotencyConflict::class);
            $this->ledger()->record(new StockChange($v->id, $loc, 4_000, MovementKind::Opening, 'k', unitCostMinor: 10));
        });
    }

    public function test_sales_below_zero_are_accepted_and_flagged(): void
    {
        $this->as($this->business, function () {
            $v = $this->makeVariant();
            $m = $this->ledger()->record(new StockChange($v->id, $this->location()->id, -2_000, MovementKind::Sale, 's1'));
            $this->assertTrue($m->went_negative);
            $this->assertSame(-2_000, StockLevel::query()->value('on_hand_milli'));
        });
    }

    public function test_transfer_moves_quantity_and_cost_together(): void
    {
        $this->as($this->business, function () {
            $v = $this->makeVariant();
            $floor = $this->location('Shop floor')->id;
            $back = $this->location('Back store')->id;
            $this->ledger()->record(new StockChange($v->id, $back, 24_000, MovementKind::Receipt, 'r', unitCostMinor: 700));
            [$out, $in] = $this->ledger()->transfer($v->id, $back, $floor, 6_000, 't1');

            $this->assertSame(18_000, $this->ledger()->rebuild($v->id, $back));
            $this->assertSame(6_000, $this->ledger()->rebuild($v->id, $floor));
            $this->assertSame(700, $in->unit_cost_minor);
            $this->assertSame($out->transfer_group_id, $in->transfer_group_id);
        });
    }

    public function test_movements_cannot_be_edited_or_deleted(): void
    {
        $this->as($this->business, function () {
            $v = $this->makeVariant();
            $m = $this->ledger()->record(new StockChange($v->id, $this->location()->id, 1_000, MovementKind::Opening, 'x', unitCostMinor: 1));

            try {
                $m->update(['qty_milli' => 9_000]);
                $this->fail('Model update allowed');
            } catch (LogicException) {
            }
            try {
                $m->delete();
                $this->fail('Model delete allowed');
            } catch (LogicException) {
            }
            try {
                // Savepoint, so the trigger's error does not abort the test's PostgreSQL transaction.
                DB::transaction(fn () => DB::table('stock_movements')->where('id', $m->id)->update(['qty_milli' => 9_000]));
                $this->fail('Raw update allowed');
            } catch (QueryException) {
            }
            $this->assertSame(1_000, StockMovement::query()->value('qty_milli'));
        });
    }

    public function test_stock_always_rebuilds_from_its_movements(): void
    {
        mt_srand(64);
        $this->as($this->business, function () {
            $variants = [$this->makeVariant(sku: 'A'), $this->makeVariant(sku: 'B'), $this->makeVariant(sku: 'C')];
            $locs = [$this->location('Shop floor')->id, $this->location('Back store')->id];
            $kinds = [MovementKind::Receipt, MovementKind::Sale, MovementKind::Adjustment, MovementKind::CustomerReturn, MovementKind::Wastage];

            for ($i = 0; $i < 300; $i++) {
                $v = $variants[mt_rand(0, 2)]->id;
                if (mt_rand(0, 9) === 0) {
                    $this->ledger()->transfer($v, $locs[0], $locs[1], mt_rand(1, 5000), "t{$i}");

                    continue;
                }
                $kind = $kinds[mt_rand(0, 4)];
                $qty = mt_rand(1, 20_000) * (in_array($kind, [MovementKind::Sale, MovementKind::Wastage], true) ? -1 : (mt_rand(0, 3) === 0 ? -1 : 1));
                $this->ledger()->record(new StockChange($v, $locs[mt_rand(0, 1)], $qty, $kind, "m{$i}", unitCostMinor: mt_rand(1, 5000)));
            }

            $this->assertSame([], $this->ledger()->mismatches());
        });
        $this->assertSame(0, Artisan::call('stock:verify'));
    }
}
