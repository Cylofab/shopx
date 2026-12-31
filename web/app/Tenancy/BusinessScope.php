<?php

namespace App\Tenancy;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Scope;

/** @implements Scope<Model> */
final class BusinessScope implements Scope
{
    /**
     * @param  Builder<covariant Model>  $builder
     */
    public function apply(Builder $builder, Model $model): void
    {
        $current = app(CurrentBusiness::class);
        if ($current->isBypassed()) {
            return;
        }
        $builder->where($model->qualifyColumn('business_id'), $current->idOrFail());
    }
}
