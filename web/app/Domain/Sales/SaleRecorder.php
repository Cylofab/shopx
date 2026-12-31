<?php

namespace App\Domain\Sales;

use App\Domain\Accounting\ChartOfAccounts;
use App\Domain\Accounting\JournalPoster;
use App\Domain\Accounting\PostingLine;
use App\Domain\Stock\MovementKind;
use App\Domain\Stock\StockChange;
use App\Domain\Stock\StockLedger;
use App\Models\Business;
use App\Models\Product;
use App\Models\ProductUnit;
use App\Models\ProductVariant;
use App\Models\Sale;
use App\Models\SaleLine;
use App\Models\SalePayment;
use App\Models\StockLocation;
use App\Models\TaxRate;
use App\Support\Money;
use App\Tenancy\CurrentBusiness;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Throwable;

/**
 * Records a finished sale sent by a till.
 *
 * - Rule 2: totals, tax and change are recalculated here from each line's
 *   price and quantity; the till's own totals are kept only to compare.
 *   The till's price is what the customer paid, so it is booked; a price that
 *   differs from the catalog is flagged for a manager, not refused.
 * - Rule 3: stock moves through StockLedger only.
 * - Rule 5: the sale, its lines and payments are append-only.
 * - Rule 6: the till's sale id makes a resend harmless. The same id with the
 *   same content is "duplicate" (already recorded); different content is a
 *   "conflict" and nothing is changed.
 * - A completed sale is never refused for business reasons (stock, prices,
 *   blocked till); only an unreadable one is.
 */
final class SaleRecorder
{
    public const METHODS = ['cash', 'card', 'qr'];

    public function __construct(
        private readonly CurrentBusiness $current,
        private readonly StockLedger $stock,
        private readonly JournalPoster $journals,
    ) {}

    /**
     * @param  array<string, mixed>  $payload
     * @return array{id: string, status: 'accepted'|'duplicate'|'conflict'|'rejected', error?: string, flags?: list<string>}
     */
    public function record(string $branchId, string $deviceId, array $payload): array
    {
        $id = is_string($payload['id'] ?? null) ? $payload['id'] : '';
        try {
            $sale = SalePayload::parse($payload);
        } catch (InvalidSale $e) {
            return ['id' => $id, 'status' => 'rejected', 'error' => $e->getMessage()];
        }

        $existing = Sale::query()->find($sale->id);
        if ($existing !== null) {
            return $existing->payload_hash === $sale->hash()
                ? ['id' => $sale->id, 'status' => 'duplicate']
                : ['id' => $sale->id, 'status' => 'conflict', 'error' => 'A different sale with this id is already recorded.'];
        }

        try {
            $recorded = DB::transaction(fn () => $this->store($branchId, $deviceId, $sale));
        } catch (InvalidSale $e) {
            return ['id' => $sale->id, 'status' => 'rejected', 'error' => $e->getMessage()];
        } catch (Throwable $e) {
            // Another till racing with the same id, or an id another business holds.
            $again = Sale::query()->find($sale->id);
            if ($again !== null) {
                return $again->payload_hash === $sale->hash() ? ['id' => $sale->id, 'status' => 'duplicate'] : ['id' => $sale->id, 'status' => 'conflict', 'error' => 'A different sale with this id is already recorded.'];
            }
            report($e);

            return ['id' => $sale->id, 'status' => 'rejected', 'error' => 'The server could not record this sale. It will be sent again.'];
        }

        return ['id' => $sale->id, 'status' => 'accepted', 'flags' => $recorded->flags];
    }

    private function store(string $branchId, string $deviceId, SalePayload $sale): Sale
    {
        $location = StockLocation::query()->where('branch_id', $branchId)->orderByRaw("CASE WHEN kind = 'floor' THEN 0 ELSE 1 END")->orderBy('created_at')->first()
            ?? throw new InvalidSale('The till\'s branch has no stock location.');
        $timezone = (string) (Business::query()->whereKey($this->current->idOrFail())->value('timezone') ?: config('app.timezone'));
        $soldAt = $sale->soldAt->greaterThan(now()) ? CarbonImmutable::now() : $sale->soldAt; // a fast till clock cannot date a sale in the future
        $localDate = $soldAt->setTimezone($timezone)->format('Y-m-d');

        $variants = ProductVariant::query()->whereIn('id', array_column($sale->lines, 'variant_id'))->get()->keyBy('id');
        $products = Product::query()->whereIn('id', $variants->pluck('product_id'))->get()->keyBy('id');
        $packIds = array_values(array_filter(array_column($sale->lines, 'product_unit_id')));
        $packs = ProductUnit::query()->whereIn('id', $packIds)->get()->keyBy('id');

        $flags = [];
        $lines = [];
        $gross = $discount = $tax = $cost = 0;
        foreach ($sale->lines as $l) {
            $variant = $variants[$l['variant_id']] ?? throw new InvalidSale("Line {$l['line_no']}: product is not in this business's catalog.");
            /** @var Product $product */
            $product = $products[$variant->getAttribute('product_id')];
            $pack = null;
            if ($l['product_unit_id'] !== null) {
                $pack = $packs[$l['product_unit_id']] ?? null;
                if ($pack === null || $pack->getAttribute('variant_id') !== $variant->id) {
                    throw new InvalidSale("Line {$l['line_no']}: pack does not belong to this product.");
                }
            }
            $factor = $pack ? (int) $pack->getAttribute('factor_milli') : 1000;
            $baseQty = Money::divRound($l['qty_milli'] * $factor, 1000);
            $catalogPrice = $pack
                ? ($pack->getAttribute('price_minor') !== null ? (int) $pack->getAttribute('price_minor') : Money::of((int) $variant->getAttribute('price_minor'))->timesQty($factor)->minor)
                : (int) $variant->getAttribute('price_minor');
            if ($catalogPrice !== $l['unit_price_minor']) {
                $flags['price_differs'] = true;
            }

            $lineGross = Money::of($l['unit_price_minor'])->timesQty($l['qty_milli'])->minor;
            if ($l['discount_minor'] > $lineGross) {
                throw new InvalidSale("Line {$l['line_no']}: discount is larger than the line.");
            }
            $net = $lineGross - $l['discount_minor'];
            $taxCode = $product->getAttribute('tax_code');
            $rate = $this->rateFor($taxCode, $localDate);
            $lineTax = Money::of($net)->inclusiveTax($rate)->minor;

            $movement = $this->stock->record(new StockChange(
                $variant->id, $location->id, -$baseQty, MovementKind::Sale, "sale:{$sale->id}:{$l['line_no']}",
                referenceType: 'sale', referenceId: $sale->id, occurredAt: $soldAt,
            ));
            if ($movement->went_negative) {
                $flags['went_negative'] = true;
            }
            $lineCost = Money::of($movement->unit_cost_minor)->timesQty($baseQty)->minor;

            $gross += $lineGross;
            $discount += $l['discount_minor'];
            $tax += $lineTax;
            $cost += $lineCost;
            $lines[] = [
                'line_no' => $l['line_no'],
                'variant_id' => $variant->id,
                'product_unit_id' => $pack?->id,
                'name' => (string) $product->getAttribute('name'),
                'qty_milli' => $l['qty_milli'],
                'base_qty_milli' => $baseQty,
                'unit_price_minor' => $l['unit_price_minor'],
                'catalog_price_minor' => $catalogPrice,
                'gross_minor' => $lineGross,
                'discount_minor' => $l['discount_minor'],
                'net_minor' => $net,
                'tax_code' => $taxCode,
                'tax_rate_bp' => $rate,
                'tax_minor' => $lineTax,
                'unit_cost_minor' => $movement->unit_cost_minor,
                'cost_minor' => $lineCost,
            ];
        }

        $total = $gross - $discount;
        $tendered = array_sum(array_column($sale->payments, 'amount_minor'));
        $cashTendered = array_sum(array_map(fn ($p) => $p['method'] === 'cash' ? $p['amount_minor'] : 0, $sale->payments));
        // Change only comes out of cash.
        $change = max(0, min($tendered - $total, $cashTendered));
        $received = $tendered - $change;
        if ($received < $total) {
            $flags['paid_short'] = true;
        }
        if ($sale->tillTotalMinor !== $total) {
            $flags['total_differs'] = true;
        }

        $entry = $this->postJournal($sale, $localDate, $total, $gross, $discount, $tax, $cost, $cashTendered - $change, $received);

        $record = new Sale([
            'branch_id' => $branchId,
            'location_id' => $location->id,
            'device_id' => $deviceId,
            'number' => $sale->number,
            'sold_at' => $soldAt,
            'gross_minor' => $gross,
            'discount_minor' => $discount,
            'tax_minor' => $tax,
            'total_minor' => $total,
            'paid_minor' => $tendered,
            'change_minor' => $change,
            'till_total_minor' => $sale->tillTotalMinor,
            'flags' => array_keys($flags),
            'flagged' => $flags !== [],
            'payload_hash' => $sale->hash(),
            'journal_entry_id' => $entry,
            'received_at' => now(),
        ]);
        // The till's own id, set explicitly: id is never mass-assignable, and it is what makes a resend harmless.
        $record->id = $sale->id;
        $record->save();
        foreach ($lines as $line) {
            SaleLine::query()->create($line + ['sale_id' => $record->id]);
        }
        foreach ($sale->payments as $p) {
            SalePayment::query()->create($p + ['sale_id' => $record->id]);
        }

        return $record;
    }

    /**
     * DR cash and card clearing for what was received, DR discounts,
     * CR sales (net of tax, before discount), CR tax payable; any gap between
     * what was received and the total goes to Cash Over and Short. Cost of the
     * goods moves from Inventory to Cost of Goods Sold.
     */
    private function postJournal(SalePayload $sale, string $date, int $total, int $gross, int $discount, int $tax, int $cost, int $cashKept, int $received): ?string
    {
        $card = $received - $cashKept;
        $lines = array_filter([
            $cashKept > 0 ? PostingLine::debit(ChartOfAccounts::CASH, $cashKept) : null,
            $card > 0 ? PostingLine::debit(ChartOfAccounts::CARD_CLEARING, $card) : null,
            $discount > 0 ? PostingLine::debit(ChartOfAccounts::DISCOUNTS, $discount) : null,
            $gross - $tax > 0 ? PostingLine::credit(ChartOfAccounts::SALES, $gross - $tax) : null,
            $tax > 0 ? PostingLine::credit(ChartOfAccounts::TAX_PAYABLE, $tax) : null,
            $received < $total ? PostingLine::debit(ChartOfAccounts::CASH_OVER_SHORT, $total - $received) : null,
            $received > $total ? PostingLine::credit(ChartOfAccounts::CASH_OVER_SHORT, $received - $total) : null,
            $cost > 0 ? PostingLine::debit(ChartOfAccounts::COGS, $cost) : null,
            $cost > 0 ? PostingLine::credit(ChartOfAccounts::INVENTORY, $cost) : null,
        ]);
        if (count($lines) < 2) {
            return null; // nothing of value changed hands (a zero bill of zero-cost items)
        }

        return $this->journals->post(
            CarbonImmutable::parse($date), array_values($lines), "sale:{$sale->id}", "Sale {$sale->number}", 'sale', $sale->id,
        )->id;
    }

    private function rateFor(?string $code, string $date): int
    {
        if ($code === null || $code === '') {
            return 0;
        }

        return (int) (TaxRate::query()
            ->where('code', $code)
            ->whereDate('starts_on', '<=', $date)
            ->where(fn ($q) => $q->whereNull('ends_on')->orWhereDate('ends_on', '>=', $date))
            ->orderByDesc('starts_on')
            ->value('rate_bp') ?? 0);
    }
}
