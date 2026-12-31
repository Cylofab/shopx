<?php

namespace App\Http\Controllers\Till;

use App\Http\Controllers\Controller;
use App\Licensing\DeviceActivation;
use App\Licensing\Models\ActivationRequest;
use App\Licensing\Models\Device;
use App\Licensing\PassIssuer;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Public endpoints a not-yet-activated till calls. */
final class ActivationController extends Controller
{
    public function store(Request $request, DeviceActivation $activation): JsonResponse
    {
        $data = $request->validate([
            'public_key' => ['required', 'string', 'max:100'],
            'kind' => ['required', 'in:till,phone'],
            'device_info' => ['sometimes', 'array'],
            'device_info.hostname' => ['sometimes', 'string', 'max:100'],
            'device_info.os' => ['sometimes', 'string', 'max:100'],
            'device_info.app_version' => ['sometimes', 'string', 'max:30'],
        ]);

        ['request' => $req, 'code' => $code] = $activation->request($data['public_key'], $data['kind'], $data['device_info'] ?? []);

        return response()->json([
            'request_id' => $req->id,
            'code' => $code,
            'expires_at' => $req->expires_at->toIso8601ZuluString(),
        ], 201);
    }

    /** The till polls until the owner approves. The pass only works with the till's private key. */
    public function show(ActivationRequest $activationRequest, PassIssuer $passes): JsonResponse
    {
        $status = $activationRequest->status === 'pending' && $activationRequest->expires_at->isPast() ? 'expired' : $activationRequest->status;
        $body = ['status' => $status];

        if ($status === 'approved' && $activationRequest->device_id !== null) {
            $device = Device::query()->with('licence')->findOrFail($activationRequest->device_id);
            $body['device_id'] = $device->id;
            $body['pass'] = $passes->issue($device->licence, $device);
        }

        return response()->json($body);
    }
}
