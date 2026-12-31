<?php

namespace App\Licensing;

use App\Licensing\Models\Device;
use App\Licensing\Models\Licence;
use Carbon\CarbonInterface;
use Illuminate\Support\Carbon;

/**
 * Builds and signs the device pass: a token the till verifies offline with
 * the vendor public key compiled into it.
 *
 * token   = base64url(payload_json) "." base64url(signature)
 * message = "shopx-pass:v1:" + base64url(payload_json)
 */
final class PassIssuer
{
    public const DOMAIN = 'shopx-pass:v1:';

    public function __construct(private readonly LicenceSigner $signer) {}

    public function issue(Licence $licence, Device $device, ?CarbonInterface $now = null): string
    {
        $now ??= Carbon::now();
        $payload = [
            'v' => 1,
            'licence_id' => $licence->id,
            'licence_number' => $licence->licence_number,
            'business_id' => $licence->business_id,
            'branch_id' => $device->branch_id,
            'device_id' => $device->id,
            'key_fingerprint' => $device->key_fingerprint,
            'plan' => $licence->plan,
            'addons' => $licence->addons ?? [],
            'limits' => $licence->limits,
            'is_trial' => $licence->is_trial,
            'licence_ends_at' => $licence->ends_at->toIso8601ZuluString(),
            'updates_until' => $licence->updates_until?->toIso8601ZuluString(),
            'grace_days' => $licence->grace_days,
            'warning_days' => $licence->warning_days,
            'suspended' => $licence->suspended_at !== null,
            'issued_at' => $now->toIso8601ZuluString(),
            'pass_expires_at' => $now->copy()->addDays((int) config('licensing.pass_days'))->toIso8601ZuluString(),
        ];

        $body = Base64Url::encode(json_encode($payload, JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES));

        return $body.'.'.Base64Url::encode($this->signer->sign(self::DOMAIN.$body));
    }

    /**
     * Server-side check, used by tests and the support portal.
     *
     * @return array<string, mixed>|null payload, or null when the signature fails
     */
    public static function verify(string $token, string $publicKey): ?array
    {
        if (strlen($publicKey) !== SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES) {
            return null;
        }
        $parts = explode('.', $token);
        if (count($parts) !== 2) {
            return null;
        }
        [$body, $sig] = $parts;
        $rawSig = Base64Url::decode($sig);
        $json = Base64Url::decode($body);
        if ($rawSig === null || $json === null || strlen($rawSig) !== SODIUM_CRYPTO_SIGN_BYTES) {
            return null;
        }
        if (! sodium_crypto_sign_verify_detached($rawSig, self::DOMAIN.$body, $publicKey)) {
            return null;
        }

        return json_decode($json, true, flags: JSON_THROW_ON_ERROR);
    }
}
