<?php

namespace App\Models;

use App\Support\AppendOnly;
use App\Tenancy\BelongsToBusiness;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * @property string $account_id
 * @property int $debit_minor
 * @property int $credit_minor
 */
class JournalLine extends Model
{
    use AppendOnly, BelongsToBusiness;

    public $timestamps = false;

    protected $guarded = ['id', 'business_id'];

    protected function casts(): array
    {
        return ['debit_minor' => 'integer', 'credit_minor' => 'integer'];
    }

    /** @return BelongsTo<Account, $this> */
    public function account(): BelongsTo
    {
        return $this->belongsTo(Account::class);
    }
}
