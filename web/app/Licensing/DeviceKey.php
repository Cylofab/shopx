<?php

namespace App\Licensing;

use InvalidArgumentException;

/** A device's Ed25519 public key as sent by the till (standard base64). */
final readonly class DeviceKey
{
    /** @param non-empty-string $raw 32 bytes, checked by fromBase64() */
    private function __construct(public string $raw) {}

    public static function fromBase64(string $b64): self
    {
        $raw = base64_decode($b64, true);
        if ($raw === false || $raw === '' || strlen($raw) !== SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES) {
            throw new InvalidArgumentException('Device public key must be 32 bytes, base64.');
        }

        return new self($raw);
    }

    public function base64(): string
    {
        return base64_encode($this->raw);
    }

    public function fingerprint(): string
    {
        return hash('sha256', $this->raw);
    }

    public function verify(string $message, string $signature): bool
    {
        return strlen($signature) === SODIUM_CRYPTO_SIGN_BYTES
            && sodium_crypto_sign_verify_detached($signature, $message, $this->raw);
    }
}
