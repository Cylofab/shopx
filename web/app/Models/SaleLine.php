<?php

namespace App\Models;

use App\Support\AppendOnly;
use App\Tenancy\BelongsToBusiness;
use Illuminate\Database\Eloquent\Model;

/**
 * @property int $id
 * @property string $sale_id
 * @property int $line_no
 * @property string $variant_id
 * @property string|null $product_unit_id
 * @property string $name
 * @property int $qty_milli
 * @property int $base_qty_milli
 * @property int $unit_price_minor
 * @property int $catalog_price_minor
 * @property int $gross_minor
 * @property int $discount_minor
 * @property int $net_minor
 * @property string|null $tax_code
 * @property int $tax_rate_bp
 * @property int $tax_minor
 * @property int $unit_cost_minor
 * @property int $cost_minor
 */
class SaleLine extends Model
{
    use AppendOnly, BelongsToBusiness;

    public $timestamps = false;

    protected $guarded = ['id', 'business_id'];

    protected function casts(): array
    {
        return [
            'line_no' => 'integer',
            'qty_milli' => 'integer',
            'base_qty_milli' => 'integer',
            'unit_price_minor' => 'integer',
            'catalog_price_minor' => 'integer',
            'gross_minor' => 'integer',
            'discount_minor' => 'integer',
            'net_minor' => 'integer',
            'tax_rate_bp' => 'integer',
            'tax_minor' => 'integer',
            'unit_cost_minor' => 'integer',
            'cost_minor' => 'integer',
        ];
    }
}
