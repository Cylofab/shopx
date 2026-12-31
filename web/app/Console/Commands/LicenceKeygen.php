<?php

namespace App\Console\Commands;

use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;

#[Signature('licence:keygen')]
#[Description('Create an Ed25519 key pair for signing licences (development only; production uses KMS/HSM)')]
final class LicenceKeygen extends Command
{
    public function handle(): int
    {
        $pair = sodium_crypto_sign_keypair();
        $this->line('Add to web/.env (keep the secret key out of git):');
        $this->line('LICENCE_SIGNING_SECRET_KEY='.base64_encode(sodium_crypto_sign_secretkey($pair)));
        $this->line('LICENCE_SIGNING_PUBLIC_KEY='.base64_encode(sodium_crypto_sign_publickey($pair)));
        $this->newLine();
        $this->line('Build the till with the public key: SHOPX_VENDOR_PUBLIC_KEY=<public key> npm run tauri build');

        return self::SUCCESS;
    }
}
