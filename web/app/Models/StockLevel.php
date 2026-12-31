<?php

namespace App\Models;

use App\Tenancy\BelongsToBusiness;
use Illuminate\Database\Eloquent\Model;

/**
 * @property string $business_id
 */
class StockLevel extends Model
{
    use BelongsToBusiness;

    protected $guarded = ['id', 'business_id'];

    protected function casts(): array
    {
        return ['on_hand_milli' => 'integer', 'avg_cost_minor' => 'integer'];
    }
}
