<?php

namespace App\Licensing;

use RuntimeException;

final class LicensingException extends RuntimeException
{
    public function __construct(string $message, public readonly string $reason, public readonly int $status = 422)
    {
        parent::__construct($message);
    }
}
