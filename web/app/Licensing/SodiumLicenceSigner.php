<?php

namespace App\Licensing;

use RuntimeException;

final class SodiumLicenceSigner implements LicenceSigner
{
    private readonly string $secretKey;

    public function __construct(?string $secretKeyBase64)
    {
        $raw = $secretKeyBase64 === null ? false : base64_decode($secretKeyBase64, true);
        if ($raw === false || strlen($raw) !== SODIUM_CRYPTO_SIGN_SECRETKEYBYTES) {
            throw new RuntimeException('LICENCE_SIGNING_SECRET_KEY is missing or invalid. Run `php artisan licence:keygen`.');
        }
        $this->secretKey = $raw;
    }

    public function sign(string $message): string
    {
        return sodium_crypto_sign_detached($message, $this->secretKey);
    }

    public function publicKey(): string
    {
        return sodium_crypto_sign_publickey_from_secretkey($this->secretKey);
    }
}
