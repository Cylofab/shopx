<?php

namespace App\Licensing;

use App\Licensing\Models\ActivationRequest;
use App\Licensing\Models\Device;
use App\Licensing\Models\Licence;
use App\Licensing\Models\LicenceEvent;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

/**
 * Activating a till (plan: "Activating a till"):
 *  1. the till creates its own key pair and calls request() with the public key
 *  2. it shows the short code; the owner approves it with branch and name
 *  3. the server binds the key to the licence and returns a signed 30-day pass
 *  4. the till renews the pass with a request signed by its key
 * Offline: the till's signed request code is pasted into the portal, which
 * returns the pass as the response code.
 */
final class DeviceActivation
{
    /** Short-code alphabet without look-alikes (0/O, 1/I/L). */
    private const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

    public const OFFLINE_DOMAIN = 'shopx-offline-activation:v1:';

    public function __construct(private readonly PassIssuer $passes) {}

    /**
     * @param  array<string, mixed>  $deviceInfo
     * @return array{request: ActivationRequest, code: string}
     */
    public function request(string $publicKeyBase64, string $kind, array $deviceInfo = []): array
    {
        $key = $this->parseKey($publicKeyBase64);
        $this->assertKind($kind);
        if (Device::query()->where('key_fingerprint', $key->fingerprint())->exists()) {
            throw new LicensingException('This device key is already registered.', 'key_in_use', 409);
        }

        $code = $this->newCode();
        $request = ActivationRequest::query()->create([
            // Rule 8: codes are never stored readable.
            'code_hash' => self::hashCode($code),
            'public_key' => $key->base64(),
            'key_fingerprint' => $key->fingerprint(),
            'kind' => $kind,
            'device_info' => $deviceInfo,
            'status' => 'pending',
            'expires_at' => Carbon::now()->addMinutes((int) config('licensing.activation_code_minutes')),
        ]);

        return ['request' => $request, 'code' => $code];
    }

    /** @return array{device: Device, pass: string} */
    public function approve(string $code, Licence $licence, string $branchId, string $name, ?int $approverId): array
    {
        return DB::transaction(function () use ($code, $licence, $branchId, $name, $approverId) {
            $request = ActivationRequest::query()
                ->where('code_hash', self::hashCode($code))
                ->lockForUpdate()
                ->first();

            if ($request === null || $request->status !== 'pending') {
                throw new LicensingException('Code not found or already used.', 'code_invalid', 404);
            }
            if ($request->expires_at->isPast()) {
                $request->update(['status' => 'expired']);
                throw new LicensingException('This code has expired. Restart activation on the till.', 'code_expired', 410);
            }

            $device = $this->createDevice($licence, $request->public_key, $request->kind, $branchId, $name, $approverId);
            // The till said which version it runs when it asked; keep it so the devices page shows it before the first renewal.
            $info = $request->getAttribute('device_info');
            $version = is_array($info) && is_string($info['app_version'] ?? null) ? $info['app_version'] : null;
            if ($version !== null) {
                $device->forceFill(['app_version' => $version])->save();
            }
            $request->update(['status' => 'approved', 'device_id' => $device->id, 'approved_by' => $approverId]);

            return ['device' => $device, 'pass' => $this->passes->issue($licence, $device)];
        });
    }

    /**
     * Offline activation. requestCode = base64url(json) "." base64url(sig by the device key).
     *
     * @return array{device: Device, pass: string}
     */
    public function approveOffline(string $requestCode, Licence $licence, string $branchId, string $name, ?int $approverId): array
    {
        $parts = explode('.', trim($requestCode));
        $json = count($parts) === 2 ? Base64Url::decode($parts[0]) : null;
        $sig = count($parts) === 2 ? Base64Url::decode($parts[1]) : null;
        $data = $json === null ? null : json_decode($json, true);
        if (! is_array($data) || $sig === null || ! is_string($data['public_key'] ?? null) || ! is_string($data['kind'] ?? null)) {
            throw new LicensingException('Request code is not readable.', 'request_code_invalid');
        }
        $key = $this->parseKey($data['public_key']);
        if (! $key->verify(self::OFFLINE_DOMAIN.$parts[0], $sig)) {
            throw new LicensingException('Request code signature does not match.', 'request_code_invalid');
        }
        $this->assertKind($data['kind']);

        return DB::transaction(function () use ($licence, $key, $data, $branchId, $name, $approverId) {
            $device = $this->createDevice($licence, $key->base64(), $data['kind'], $branchId, $name, $approverId);

            return ['device' => $device, 'pass' => $this->passes->issue($licence, $device)];
        });
    }

    /** Daily quiet renewal; also the point where the server enforces limits and blocks. */
    public function renew(Device $device, ?string $appVersion): string
    {
        $licence = $device->licence;
        if ($device->status !== 'active') {
            LicenceEvent::log('device.renew_refused', $licence->id, $device->id, details: ['status' => $device->status]);
            throw new LicensingException('This device is blocked.', 'device_blocked', 403);
        }

        $device->forceFill(['last_seen_at' => Carbon::now(), 'app_version' => $appVersion])->save();
        LicenceEvent::log('device.renewed', $licence->id, $device->id, details: ['app_version' => $appVersion]);

        return $this->passes->issue($licence, $device);
    }

    private function createDevice(Licence $licence, string $publicKeyB64, string $kind, string $branchId, string $name, ?int $approverId): Device
    {
        // Lock the licence row so two approvals cannot both take the last seat.
        Licence::query()->whereKey($licence->id)->lockForUpdate()->first();

        $key = DeviceKey::fromBase64($publicKeyB64);
        if (Device::query()->where('key_fingerprint', $key->fingerprint())->exists()) {
            throw new LicensingException('This device key is already registered.', 'key_in_use', 409);
        }

        $this->assertSeatFree($licence, $kind, $approverId);

        $device = Device::query()->create([
            'licence_id' => $licence->id,
            'branch_id' => $branchId,
            'kind' => $kind,
            'name' => $name,
            'public_key' => $key->base64(),
            'key_fingerprint' => $key->fingerprint(),
            'status' => 'active',
            'activated_at' => Carbon::now(),
            'number' => $this->nextNumber($licence),
        ]);
        LicenceEvent::log('device.activated', $licence->id, $device->id, $approverId, ['branch_id' => $branchId, 'name' => $name, 'kind' => $kind]);

        return $device;
    }

    /** Let a blocked device work again. It needs a free seat, like a new one. */
    public function unblock(Device $device, ?int $approverId): void
    {
        DB::transaction(function () use ($device, $approverId) {
            $licence = Licence::query()->whereKey($device->licence_id)->lockForUpdate()->firstOrFail();
            $device = Device::query()->whereKey($device->id)->lockForUpdate()->firstOrFail();
            if ($device->status !== 'blocked') {
                throw new LicensingException('Only a blocked device can be unblocked.', 'not_blocked');
            }
            $this->assertSeatFree($licence, $device->kind, $approverId);
            $device->forceFill(['status' => 'active'])->save();
            LicenceEvent::log('device.unblocked', $licence->id, $device->id, $approverId);
        });
    }

    /** Short number for receipt numbers; given lazily to devices activated before numbers existed. */
    public function ensureNumber(Device $device): int
    {
        if ($device->number !== null) {
            return $device->number;
        }

        return DB::transaction(function () use ($device) {
            $licence = Licence::query()->whereKey($device->licence_id)->lockForUpdate()->firstOrFail();
            $fresh = Device::query()->whereKey($device->id)->firstOrFail();
            if ($fresh->number === null) {
                $fresh->forceFill(['number' => $this->nextNumber($licence)])->save();
            }
            $device->number = $fresh->number;

            return (int) $fresh->number;
        });
    }

    /** Call with the licence row locked. */
    private function nextNumber(Licence $licence): int
    {
        return (int) Device::query()->where('licence_id', $licence->id)->max('number') + 1;
    }

    /** Call with the licence row locked, so two approvals cannot both take the last seat. */
    private function assertSeatFree(Licence $licence, string $kind, ?int $approverId): void
    {
        $limitKey = $kind === 'till' ? 'tills' : 'phones';
        $used = Device::query()->where('licence_id', $licence->id)->where('kind', $kind)->where('status', 'active')->count();
        $limit = (int) ($licence->limits[$limitKey] ?? 0);
        if ($used >= $limit) {
            LicenceEvent::log('device.refused_limit', $licence->id, actor: $approverId, details: ['kind' => $kind, 'used' => $used]);
            throw new LicensingException("This licence allows {$limit} {$kind}".($limit === 1 ? '' : 's').", and {$used} ".($used === 1 ? 'is' : 'are')." in use. Buy another {$kind}, or block one you no longer use.", 'limit_reached', 402);
        }
    }

    public static function hashCode(string $code): string
    {
        return hash('sha256', strtoupper(str_replace(['-', ' '], '', $code)));
    }

    private function newCode(): string
    {
        $raw = '';
        for ($i = 0; $i < 8; $i++) {
            $raw .= self::ALPHABET[random_int(0, strlen(self::ALPHABET) - 1)];
        }

        return substr($raw, 0, 4).'-'.substr($raw, 4);
    }

    /** A malformed key from a till is the caller's error (422), not a server fault. */
    private function parseKey(string $publicKeyBase64): DeviceKey
    {
        try {
            return DeviceKey::fromBase64($publicKeyBase64);
        } catch (InvalidArgumentException $e) {
            throw new LicensingException($e->getMessage(), 'bad_key');
        }
    }

    private function assertKind(string $kind): void
    {
        if (! in_array($kind, ['till', 'phone'], true)) {
            throw new LicensingException('Device kind must be till or phone.', 'bad_kind');
        }
    }
}
