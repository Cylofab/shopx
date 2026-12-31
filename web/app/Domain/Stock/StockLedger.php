<?php

namespace App\Domain\Stock;

use App\Models\ProductVariant;
use App\Models\StockLevel;
use App\Models\StockLocation;
use App\Models\StockMovement;
use App\Support\Money;
use App\Tenancy\CurrentBusiness;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use InvalidArgumentException;

/**
 * The only route by which stock changes (rule 3).
 *
 * Each change appends a StockMovement and updates the StockLevel cache in the
 * same transaction, with the level row locked. A retry with the same
 * idempotency key returns the original movement instead of applying twice
 * (rule 6). Stock may go below zero: a completed sale is never refused, the
 * movement is flagged went_negative for a manager to review.
 */
final class StockLedger
{
    public function __construct(private readonly CurrentBusiness $current) {}

    public function record(StockChange $change): StockMovement
    {
        return DB::transaction(fn () => $this->apply($change));
    }

    /**
     * Move stock between two locations as one unit of work.
     *
     * @return array{0: StockMovement, 1: StockMovement}
     */
    public function transfer(string $variantId, string $fromLocationId, string $toLocationId, int $qtyMilli, string $idempotencyKey, ?int $userId = null, ?string $reason = null): array
    {
        if ($qtyMilli <= 0) {
            throw new InvalidArgumentException('Transfer quantity must be positive.');
        }
        if ($fromLocationId === $toLocationId) {
            throw new InvalidArgumentException('Transfer needs two different locations.');
        }

        return DB::transaction(function () use ($variantId, $fromLocationId, $toLocationId, $qtyMilli, $idempotencyKey, $userId, $reason) {
            $group = (string) Str::uuid7();
            $out = $this->apply(new StockChange($variantId, $fromLocationId, -$qtyMilli, MovementKind::TransferOut, "{$idempotencyKey}:out", userId: $userId, reason: $reason), $group);
            // Goods arrive at the cost they left with.
            $in = $this->apply(new StockChange($variantId, $toLocationId, $qtyMilli, MovementKind::TransferIn, "{$idempotencyKey}:in", unitCostMinor: $out->unit_cost_minor, userId: $userId, reason: $reason), $group);

            return [$out, $in];
        });
    }

    private function apply(StockChange $change, ?string $transferGroupId = null): StockMovement
    {
        if ($change->qtyMilli === 0) {
            throw new InvalidArgumentException('A stock movement cannot be zero.');
        }

        $existing = StockMovement::query()->where('idempotency_key', $change->idempotencyKey)->first();
        if ($existing !== null) {
            if ($existing->payload_hash !== $change->payloadHash()) {
                throw new IdempotencyConflict("Idempotency key {$change->idempotencyKey} was used for a different stock change.");
            }

            return $existing;
        }

        // Scoped lookups: a variant or location of another business is "not found".
        $variant = ProductVariant::query()->findOrFail($change->variantId);
        StockLocation::query()->findOrFail($change->locationId);

        $level = $this->lockLevel($change->variantId, $change->locationId);

        $unitCost = $level->avg_cost_minor;
        $inbound = $change->qtyMilli > 0;
        if ($inbound && $change->kind->isCostBearingInbound()) {
            if ($change->unitCostMinor === null || $change->unitCostMinor < 0) {
                throw new InvalidArgumentException("{$change->kind->value} needs a unit cost.");
            }
            $unitCost = $change->unitCostMinor;
        } elseif ($inbound && $change->kind === MovementKind::TransferIn && $change->unitCostMinor !== null) {
            $unitCost = $change->unitCostMinor;
        }

        $newOnHand = $level->on_hand_milli + $change->qtyMilli;

        if ($inbound) {
            $level->avg_cost_minor = $level->on_hand_milli <= 0
                ? $unitCost
                : Money::divRound($level->on_hand_milli * $level->avg_cost_minor + $change->qtyMilli * $unitCost, $newOnHand);
        }
        $level->on_hand_milli = $newOnHand;
        $level->save();

        $variant->avg_cost_minor = $level->avg_cost_minor;
        $variant->save();

        return StockMovement::query()->create([
            'variant_id' => $change->variantId,
            'location_id' => $change->locationId,
            'qty_milli' => $change->qtyMilli,
            'unit_cost_minor' => $unitCost,
            'kind' => $change->kind->value,
            'reason' => $change->reason,
            'reference_type' => $change->referenceType,
            'reference_id' => $change->referenceId,
            'transfer_group_id' => $transferGroupId,
            'idempotency_key' => $change->idempotencyKey,
            'payload_hash' => $change->payloadHash(),
            'went_negative' => $newOnHand < 0,
            'user_id' => $change->userId,
            'occurred_at' => $change->occurredAt ?? now(),
        ]);
    }

    private function lockLevel(string $variantId, string $locationId): StockLevel
    {
        $level = StockLevel::query()
            ->where('variant_id', $variantId)
            ->where('location_id', $locationId)
            ->lockForUpdate()
            ->first();

        if ($level !== null) {
            return $level;
        }

        // insertOrIgnore copes with two first movements racing for the same row.
        StockLevel::query()->insertOrIgnore([
            'business_id' => $this->current->idOrFail(),
            'variant_id' => $variantId,
            'location_id' => $locationId,
            'on_hand_milli' => 0,
            'avg_cost_minor' => 0,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        return StockLevel::query()
            ->where('variant_id', $variantId)
            ->where('location_id', $locationId)
            ->lockForUpdate()
            ->firstOrFail();
    }

    /** Quantity on hand rebuilt from the ledger alone. */
    public function rebuild(string $variantId, string $locationId): int
    {
        return (int) StockMovement::query()
            ->where('variant_id', $variantId)
            ->where('location_id', $locationId)
            ->sum('qty_milli');
    }

    /**
     * Every level whose cached quantity disagrees with its movements.
     *
     * @return list<array{variant_id: string, location_id: string, cached: int, ledger: int}>
     */
    public function mismatches(): array
    {
        $sums = StockMovement::query()
            ->toBase() // plain rows; global tenant scope is still applied
            ->selectRaw('variant_id, location_id, SUM(qty_milli) as total')
            ->groupBy('variant_id', 'location_id')
            ->get()
            ->mapWithKeys(fn (object $r) => [$r->variant_id.'|'.$r->location_id => (int) $r->total]);

        $out = [];
        foreach (StockLevel::query()->get() as $level) {
            $ledger = $sums->get($level->variant_id.'|'.$level->location_id, 0);
            if ($ledger !== $level->on_hand_milli) {
                $out[] = ['variant_id' => $level->variant_id, 'location_id' => $level->location_id, 'cached' => $level->on_hand_milli, 'ledger' => $ledger];
            }
        }

        return $out;
    }
}
