<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * A tenant. Not scoped itself; everything it owns is.
 *
 * @property string $id
 * @property string $name
 * @property string $slug
 * @property string $currency
 * @property string $timezone
 * @property string|null $vat_number
 * @property int $catalog_version
 */
class Business extends Model
{
    use HasUuids;

    protected $guarded = ['id'];

    /** @return HasMany<Branch, $this> */
    public function branches(): HasMany
    {
        return $this->hasMany(Branch::class);
    }
}
