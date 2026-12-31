<?php

namespace App\Licensing\Models;

use App\Licensing\DeviceKey;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * @property string $id
 * @property string $licence_id
 * @property string $branch_id
 * @property string $kind
 * @property string $name
 * @property string $public_key
 * @property string $key_fingerprint
 * @property string $status
 * @property Carbon|null $last_seen_at
 * @property int|null $number
 * @property-read Licence $licence
 */
class Device extends Model
{
    use HasUuids;

    protected $table = 'lic_devices';

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return ['activated_at' => 'datetime', 'last_seen_at' => 'datetime', 'number' => 'integer'];
    }

    /** @return BelongsTo<Licence, $this> */
    public function licence(): BelongsTo
    {
        return $this->belongsTo(Licence::class);
    }

    public function key(): DeviceKey
    {
        return DeviceKey::fromBase64($this->public_key);
    }
}
