<?php

namespace App\Tenancy;

use App\Models\Business;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Scopes a model to the current business and stamps business_id on create.
 *
 * @mixin Model
 */
trait BelongsToBusiness
{
    public static function bootBelongsToBusiness(): void
    {
        static::addGlobalScope(new BusinessScope);

        static::creating(function (Model $model): void {
            $current = app(CurrentBusiness::class);
            if ($model->getAttribute('business_id') === null) {
                $model->setAttribute('business_id', $current->idOrFail());
            }
            self::guardTenant($model, $current);
        });

        static::updating(function (Model $model): void {
            if ($model->isDirty('business_id')) {
                throw new CrossTenantWrite('business_id cannot change.');
            }
            self::guardTenant($model, app(CurrentBusiness::class));
        });
    }

    private static function guardTenant(Model $model, CurrentBusiness $current): void
    {
        if ($current->isBypassed()) {
            return;
        }
        if ($model->getAttribute('business_id') !== $current->idOrFail()) {
            throw new CrossTenantWrite(sprintf('%s belongs to another business.', $model::class));
        }
    }

    /**
     * @return BelongsTo<Business, $this>
     */
    public function business(): BelongsTo
    {
        return $this->belongsTo(Business::class);
    }
}
