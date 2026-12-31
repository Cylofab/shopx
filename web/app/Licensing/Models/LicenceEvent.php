<?php

namespace App\Licensing\Models;

use App\Support\AppendOnly;
use Illuminate\Database\Eloquent\Model;

class LicenceEvent extends Model
{
    use AppendOnly;

    public const UPDATED_AT = null;

    protected $table = 'lic_events';

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return ['details' => 'array'];
    }

    /** @param array<string, mixed> $details */
    public static function log(string $action, ?string $licenceId = null, ?string $deviceId = null, ?int $actor = null, array $details = []): void
    {
        self::query()->create([
            'action' => $action,
            'licence_id' => $licenceId,
            'device_id' => $deviceId,
            'actor_user_id' => $actor,
            'details' => $details,
            'ip' => app()->runningInConsole() ? null : request()->ip(),
        ]);
    }
}
