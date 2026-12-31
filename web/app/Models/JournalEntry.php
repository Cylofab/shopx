<?php

namespace App\Models;

use App\Support\AppendOnly;
use App\Tenancy\BelongsToBusiness;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * Written only by App\Domain\Accounting\JournalPoster.
 *
 * @property string $id
 * @property int $number
 * @property string|null $reverses_entry_id
 */
class JournalEntry extends Model
{
    use AppendOnly, BelongsToBusiness, HasUuids;

    public const UPDATED_AT = null;

    protected $guarded = ['id', 'business_id'];

    protected function casts(): array
    {
        return ['number' => 'integer', 'entry_date' => 'date'];
    }

    /** @return HasMany<JournalLine, $this> */
    public function lines(): HasMany
    {
        return $this->hasMany(JournalLine::class);
    }
}
