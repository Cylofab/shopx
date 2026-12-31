<?php

namespace App\Tenancy;

use LogicException;

final class MissingTenantContext extends LogicException
{
    public function __construct()
    {
        parent::__construct('Business-owned data was accessed without a current business. Use CurrentBusiness::run() or ::bypass().');
    }
}
