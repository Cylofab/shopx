<?php

namespace App\Licensing;

enum LicenceState: string
{
    case Active = 'active';
    case Warning = 'warning';
    case Grace = 'grace';
    case Limited = 'limited'; // no new sales; data stays open
}
