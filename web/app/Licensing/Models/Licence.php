<?php

namespace App\Licensing\Models;

use App\Licensing\LicenceState;
use App\Licensing\LicenceStateRule;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * @property string $id
 * @property string $licence_number
 * @property string $business_id
 * @property string $plan
 * @property list<string>|null $addons
 * @property array{branches: int, tills: int, phones: int} $limits
 * @property bool $is_trial
 * @property Carbon $starts_at
 * @property Carbon $ends_at
 * @property Carbon|null $updates_until
 * @property int $grace_days
 * @property int $warning_days
 * @property Carbon|null $suspended_at
 */
class Licence extends Model
{
    use HasUuids;

    protected $table = 'lic_licences';

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return [
            'addons' => 'array',
            'limits' => 'array',
            'branding' => 'array',
            'is_trial' => 'boolean',
            'starts_at' => 'datetime',
            'ends_at' => 'datetime',
            'updates_until' => 'datetime',
            'suspended_at' => 'datetime',
            'grace_days' => 'integer',
            'warning_days' => 'integer',
        ];
    }

    /** @return HasMany<Device, $this> */
    public function devices(): HasMany
    {
        return $this->hasMany(Device::class);
    }

    public function state(?CarbonInterface $now = null): LicenceState
    {
        return LicenceStateRule::evaluate(
            $now ?? Carbon::now(), $this->ends_at, null, $this->is_trial, $this->suspended_at !== null,
            $this->grace_days, $this->warning_days, (int) config('licensing.pass_warning_days'),
        );
    }
}
