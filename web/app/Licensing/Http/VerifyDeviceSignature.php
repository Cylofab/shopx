<?php

namespace App\Licensing\Http;

use App\Licensing\Base64Url;
use App\Licensing\Models\Device;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

/**
 * Authenticates a till by a signature made with its private key.
 *
 * Headers: X-Device-Id, X-Device-Timestamp (unix seconds), X-Device-Nonce,
 * X-Device-Signature (base64url Ed25519) over
 *   "shopx-device:v1\n{METHOD}\n{/path}\n{timestamp}\n{nonce}\n{sha256hex(body)}"
 * Each nonce works once (rule 7); timestamps outside the skew window fail.
 */
final class VerifyDeviceSignature
{
    public function handle(Request $request, Closure $next): Response
    {
        $deviceId = (string) $request->header('X-Device-Id');
        $ts = (string) $request->header('X-Device-Timestamp');
        $nonce = (string) $request->header('X-Device-Nonce');
        $sig = Base64Url::decode((string) $request->header('X-Device-Signature'));

        $fail = fn (string $reason) => response()->json(['message' => 'Device signature rejected.', 'reason' => $reason], 401);

        if ($deviceId === '' || ! ctype_digit($ts) || strlen($nonce) < 16 || $sig === null) {
            return $fail('missing_headers');
        }
        if (abs(time() - (int) $ts) > (int) config('licensing.signed_request_skew_seconds')) {
            return $fail('clock_skew');
        }

        $device = Device::query()->with('licence')->find($deviceId);
        if ($device === null) {
            return $fail('unknown_device');
        }

        $message = implode("\n", ['shopx-device:v1', $request->method(), '/'.ltrim($request->path(), '/'), $ts, $nonce, hash('sha256', $request->getContent())]);
        if (! $device->key()->verify($message, $sig)) {
            return $fail('bad_signature');
        }

        // insertOrIgnore, not insert + catch: a failed insert would abort an enclosing PostgreSQL transaction.
        $fresh = DB::table('lic_used_nonces')->insertOrIgnore([
            'nonce_hash' => hash('sha256', $device->id.':'.$nonce),
            'device_id' => $device->id,
            'expires_at' => now()->addSeconds(2 * (int) config('licensing.signed_request_skew_seconds')),
        ]);
        if ($fresh === 0) {
            return $fail('replayed');
        }

        $request->attributes->set('device', $device);

        return $next($request);
    }
}
