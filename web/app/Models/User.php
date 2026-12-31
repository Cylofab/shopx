<?php

namespace App\Models;

use App\Authorization\Permission;
use App\Tenancy\CrossTenantWrite;
use App\Tenancy\CurrentBusiness;
use Database\Factories\UserFactory;
use Illuminate\Contracts\Auth\MustVerifyEmail;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Illuminate\Support\Carbon;
use Laravel\Fortify\Contracts\PasskeyUser;
use Laravel\Fortify\PasskeyAuthenticatable;
use Laravel\Fortify\TwoFactorAuthenticatable;

/**
 * @property int $id
 * @property string|null $business_id
 * @property bool $is_vendor_staff
 * @property string $locale
 * @property string $name
 * @property string $email
 * @property Carbon|null $email_verified_at
 * @property string $password
 * @property string|null $two_factor_secret
 * @property string|null $two_factor_recovery_codes
 * @property Carbon|null $two_factor_confirmed_at
 * @property string|null $remember_token
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
#[Fillable(['name', 'email', 'password', 'locale'])]
#[Hidden(['password', 'two_factor_secret', 'two_factor_recovery_codes', 'remember_token'])]
class User extends Authenticatable implements MustVerifyEmail, PasskeyUser
{
    /** @use HasFactory<UserFactory> */
    use HasFactory, Notifiable, PasskeyAuthenticatable, TwoFactorAuthenticatable;

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'two_factor_confirmed_at' => 'datetime',
            'is_vendor_staff' => 'boolean',
        ];
    }

    /** @return BelongsTo<Business, $this> */
    public function business(): BelongsTo
    {
        return $this->belongsTo(Business::class);
    }

    /** @return BelongsToMany<Role, $this> */
    public function roles(): BelongsToMany
    {
        return $this->belongsToMany(Role::class)->withPivot('branch_id', 'business_id')->withTimestamps();
    }

    public function assignRole(Role $role, ?string $branchId = null): void
    {
        if ($role->business_id !== $this->business_id) {
            throw new CrossTenantWrite('Role belongs to another business.');
        }
        $this->roles()->attach($role->id, ['branch_id' => $branchId, 'business_id' => $this->business_id]);
    }

    /** True when any of the user's roles grants the permission (optionally in a branch). */
    public function hasPermission(Permission|string $permission, ?string $branchId = null, string $part = 'web_permissions'): bool
    {
        $value = $permission instanceof Permission ? $permission->value : $permission;

        if ($this->business_id === null) {
            return false;
        }
        // A user's roles always live in the user's own business.
        $roles = app(CurrentBusiness::class)->run($this->business_id, fn () => $this->roles()->get());

        return $roles->contains(function (Role $role) use ($value, $branchId, $part): bool {
            $roleBranch = $role->getRelationValue('pivot')?->getAttribute('branch_id');
            if ($branchId !== null && $roleBranch !== null && $roleBranch !== $branchId) {
                return false;
            }
            /** @var list<string> $perms */
            $perms = $role->getAttribute($part) ?? [];

            return in_array('*', $perms, true) || in_array($value, $perms, true);
        });
    }
}
