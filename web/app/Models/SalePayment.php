<?php

namespace App\Models;

use App\Support\AppendOnly;
use App\Tenancy\BelongsToBusiness;
use Illuminate\Database\Eloquent\Model;

/**
 * @property int $id
 * @property string $sale_id
 * @property string $method
 * @property int $amount_minor
 * @property string|null $reference
 */
class SalePayment extends Model
{
    use AppendOnly, BelongsToBusiness;

    public $timestamps = false;

    protected $guarded = ['id', 'business_id'];

    protected function casts(): array
    {
        return ['amount_minor' => 'integer'];
    }
}
