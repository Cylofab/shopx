<?php

return [
    /*
     * Ed25519 keys, base64. The secret key signs licences and device passes.
     * Production: replace SodiumLicenceSigner with a KMS/HSM-backed signer
     * (App\Licensing\LicenceSigner) so the secret never sits in env. If it
     * leaks, anyone can make licences.
     */
    'signing_secret_key' => env('LICENCE_SIGNING_SECRET_KEY'),
    'signing_public_key' => env('LICENCE_SIGNING_PUBLIC_KEY'),

    'pass_days' => 30,
    // A pass expiring within this many days puts the till in Warning.
    'pass_warning_days' => 7,
    'activation_code_minutes' => 30,
    'signed_request_skew_seconds' => 300,
    'trial_days' => 30,

    'plans' => [
        'starter' => ['limits' => ['branches' => 1, 'tills' => 1, 'phones' => 1]],
        'business' => ['limits' => ['branches' => 3, 'tills' => 5, 'phones' => 5]],
        'enterprise' => ['limits' => ['branches' => 1000, 'tills' => 10000, 'phones' => 10000]],
    ],
];
