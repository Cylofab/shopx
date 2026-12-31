<?php

namespace App\Models;

use App\Support\AppendOnly;
use App\Tenancy\BelongsToBusiness;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

/**
 * Written only by App\Domain\Stock\StockLedger.
 *
 * @property string $id
 * @property string $variant_id
 * @property string $location_id
 * @property int $qty_milli
 * @property int $unit_cost_minor
 * @property string $kind
 * @property string $payload_hash
 * @property bool $went_negative
 */
class StockMovement extends Model
{
    use AppendOnly, BelongsToBusiness, HasUuids;

    public const UPDATED_AT = null;

    protected $guarded = ['id', 'business_id'];

    protected function casts(): array
    {
        return [
            'qty_milli' => 'integer',
            'unit_cost_minor' => 'integer',
            'went_negative' => 'boolean',
            'occurred_at' => 'datetime',
        ];
    }
}
