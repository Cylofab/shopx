<?php

namespace App\Http\Controllers\Till;

use App\Http\Controllers\Controller;
use App\Licensing\DeviceActivation;
use App\Licensing\Models\Device;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Licence checks send only licence number, device id, app version and usage
 * counts; never sales or customer details.
 */
final class PassController extends Controller
{
    public function renew(Request $request, DeviceActivation $activation): JsonResponse
    {
        $data = $request->validate(['app_version' => ['nullable', 'string', 'max:30']]);
        /** @var Device $device */
        $device = $request->attributes->get('device');

        return response()->json([
            'pass' => $activation->renew($device, $data['app_version'] ?? null),
            'server_time' => now()->toIso8601ZuluString(),
        ]);
    }
}
