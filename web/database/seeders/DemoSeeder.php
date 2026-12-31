<?php

namespace Database\Seeders;

use App\Domain\Business\BusinessProvisioner;
use App\Licensing\LicenceIssuer;
use App\Models\User;
use Illuminate\Database\Seeder;

/**
 * Local demo data: php artisan db:seed --class=DemoSeeder
 * Never run in production.
 *
 * Test logins (local only):
 *   demo@shopx.test           Demo Grocery, Business plan (5 tills)
 *   starter@shopx.test        Demo Corner Shop, Starter plan (1 till)
 * Password for both: the DEMO_PASSWORD constant below.
 */
class DemoSeeder extends Seeder
{
    public const DEMO_PASSWORD = 'ShopxDemo!2026';

    public function run(BusinessProvisioner $provisioner, LicenceIssuer $licences): void
    {
        foreach ([
            ['Demo Grocery', 'Demo Owner', 'demo@shopx.test', 'business'],
            ['Demo Corner Shop', 'Starter Owner', 'starter@shopx.test', 'starter'],
        ] as [$business, $name, $email, $plan]) {
            if (User::query()->where('email', $email)->exists()) {
                continue;
            }
            $b = $provisioner->provision($business, ['name' => $name, 'email' => $email, 'password' => self::DEMO_PASSWORD]);
            User::query()->where('email', $email)->update(['email_verified_at' => now()]);
            $licences->issue($b->id, $plan, now()->addYear());
        }
    }
}
