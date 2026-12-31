<?php

namespace App\Authorization;

enum ApprovalMethod: string
{
    case PhoneTap = 'phone';
    case OneTimeQr = 'qr';
    case SupervisorPin = 'pin'; // also works offline
}
