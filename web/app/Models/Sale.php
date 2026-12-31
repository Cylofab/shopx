<?php

namespace App\Models;

use App\Support\AppendOnly;
use App\Tenancy\BelongsToBusiness;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * A finished sale from a till. Written only by App\Domain\Sales\SaleRecorder,
 * never edited (rule 5): a mistake is corrected by a return.
 *
 * @property string $id
 * @property string $business_id
 * @property string $branch_id
 * @property string $location_id
 * @property string $device_id
 * @property string $number
 * @property Carbon $sold_at
 * @property int $gross_minor
 * @property int $discount_minor
 * @property int $tax_minor
 * @property int $total_minor
 * @property int $paid_minor
 * @property int $change_minor
 * @property int $till_total_minor
 * @property list<string> $flags
 * @property bool $flagged
 * @property string $payload_hash
 * @property string|null $journal_entry_id
 * @property Carbon $received_at
 */
class Sale extends Model
{
    use AppendOnly, BelongsToBusiness, HasUuids;

    public const UPDATED_AT = null;

    protected $guarded = ['id', 'business_id'];

    protected function casts(): array
    {
        return [
            'sold_at' => 'datetime',
            'received_at' => 'datetime',
            'gross_minor' => 'integer',
            'discount_minor' => 'integer',
            'tax_minor' => 'integer',
            'total_minor' => 'integer',
            'paid_minor' => 'integer',
            'change_minor' => 'integer',
            'till_total_minor' => 'integer',
            'flags' => 'array',
            'flagged' => 'boolean',
        ];
    }

    /** @return HasMany<SaleLine, $this> */
    public function lines(): HasMany
    {
        return $this->hasMany(SaleLine::class)->orderBy('line_no');
    }

    /** @return HasMany<SalePayment, $this> */
    public function payments(): HasMany
    {
        return $this->hasMany(SalePayment::class);
    }

    /** @return BelongsTo<Branch, $this> */
    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }
}
