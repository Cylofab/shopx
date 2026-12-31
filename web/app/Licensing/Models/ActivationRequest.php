<?php

namespace App\Licensing\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;

/**
 * @property string $id
 * @property string $code_hash
 * @property string $public_key
 * @property string $key_fingerprint
 * @property string $kind
 * @property string $status
 * @property string|null $device_id
 * @property Carbon $expires_at
 */
class ActivationRequest extends Model
{
    use HasUuids;

    protected $table = 'lic_activation_requests';

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return ['device_info' => 'array', 'expires_at' => 'datetime'];
    }
}
