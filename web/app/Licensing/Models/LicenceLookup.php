<?php

namespace App\Licensing\Models;

use App\Licensing\LicensingException;

final class LicenceLookup
{
    /** The licence a business sells under: the one ending last. */
    public static function forBusiness(string $businessId): Licence
    {
        return Licence::query()->where('business_id', $businessId)->orderByDesc('ends_at')->first()
            ?? throw new LicensingException('This business has no licence.', 'no_licence', 402);
    }
}
