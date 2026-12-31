<?php

namespace App\Models;

use App\Tenancy\BelongsToBusiness;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * @property string $id
 * @property string $business_id
 */
class Branch extends Model
{
    use BelongsToBusiness, HasUuids;

    protected $guarded = ['id', 'business_id'];

    protected function casts(): array
    {
        return ['receipt_settings' => 'array', 'is_active' => 'boolean'];
    }

    /** @return HasMany<StockLocation, $this> */
    public function locations(): HasMany
    {
        return $this->hasMany(StockLocation::class);
    }
}
