<?php

namespace App\Licensing;

/** Signs licence material. Swap the binding for a KMS/HSM implementation in production. */
interface LicenceSigner
{
    /** Detached Ed25519 signature over $message, raw bytes. */
    public function sign(string $message): string;

    /** Raw 32-byte public key. */
    public function publicKey(): string;
}
