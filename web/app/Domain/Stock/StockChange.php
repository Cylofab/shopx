<?php

namespace App\Domain\Stock;

use DateTimeInterface;

/**
 * One requested change. qtyMilli is signed. unitCostMinor is required for
 * cost-bearing inbound kinds and ignored otherwise (average cost is used).
 */
final readonly class StockChange
{
    public function __construct(
        public string $variantId,
        public string $locationId,
        public int $qtyMilli,
        public MovementKind $kind,
        public string $idempotencyKey,
        public ?int $unitCostMinor = null,
        public ?string $reason = null,
        public ?string $referenceType = null,
        public ?string $referenceId = null,
        public ?int $userId = null,
        public ?DateTimeInterface $occurredAt = null,
    ) {}

    public function payloadHash(): string
    {
        return hash('sha256', json_encode([
            $this->variantId, $this->locationId, $this->qtyMilli, $this->kind->value,
            $this->unitCostMinor, $this->referenceType, $this->referenceId,
        ], JSON_THROW_ON_ERROR));
    }
}
