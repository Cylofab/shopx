<?php

namespace Tests;

use App\Domain\Business\BusinessProvisioner;
use App\Models\Business;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\StockLocation;
use App\Models\Unit;
use App\Models\User;
use App\Tenancy\CurrentBusiness;
use Closure;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Laravel\Fortify\Features;

abstract class TestCase extends BaseTestCase
{
    private static ?string $signingKey = null;

    protected function setUp(): void
    {
        parent::setUp();
        self::$signingKey ??= base64_encode(sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair()));
        config(['licensing.signing_secret_key' => self::$signingKey]);
    }

    protected function skipUnlessFortifyHas(string $feature, ?string $message = null): void
    {
        if (! Features::enabled($feature)) {
            $this->markTestSkipped($message ?? "Fortify feature [{$feature}] is not enabled.");
        }
    }

    protected function vendorPublicKey(): string
    {
        return sodium_crypto_sign_publickey_from_secretkey(base64_decode((string) self::$signingKey));
    }

    /** @return array{0: Business, 1: User} */
    protected function makeBusiness(string $name = 'Test Shop'): array
    {
        $email = strtolower(str_replace(' ', '', $name)).uniqid().'@example.test';
        $business = app(BusinessProvisioner::class)->provision($name, ['name' => "{$name} Owner", 'email' => $email, 'password' => 'password']);
        $owner = User::query()->where('email', $email)->firstOrFail();
        $owner->forceFill(['email_verified_at' => now()])->save();

        return [$business, $owner];
    }

    /**
     * @template T
     *
     * @param  Closure(): T  $callback
     * @return T
     */
    protected function as(Business $business, Closure $callback): mixed
    {
        return app(CurrentBusiness::class)->run($business->id, $callback);
    }

    /** Must run inside as(). */
    protected function makeVariant(int $priceMinor = 25000, string $sku = 'SKU-1'): ProductVariant
    {
        $product = Product::query()->create([
            'name' => "Product {$sku}",
            'base_unit_id' => Unit::query()->where('symbol', 'pcs')->value('id'),
            'tax_code' => 'VAT',
        ]);

        return ProductVariant::query()->create(['product_id' => $product->id, 'sku' => $sku, 'price_minor' => $priceMinor]);
    }

    /** Must run inside as(). */
    protected function location(string $name = 'Shop floor'): StockLocation
    {
        return StockLocation::query()->where('name', $name)->firstOrFail();
    }
}
