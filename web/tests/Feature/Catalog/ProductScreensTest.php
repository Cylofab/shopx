<?php

namespace Tests\Feature\Catalog;

use App\Domain\Accounting\TrialBalance;
use App\Models\Account;
use App\Models\JournalLine;
use App\Models\Product;
use App\Models\ProductBarcode;
use App\Models\Role;
use App\Models\StockLevel;
use App\Models\StockLocation;
use App\Models\Unit;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class ProductScreensTest extends TestCase
{
    use RefreshDatabase;

    /** @return array<string, mixed> */
    private function form(array $overrides = []): array
    {
        return $overrides + [
            'name' => 'Ceylon Tea 100g',
            'sku' => 'TEA-100',
            'price' => '450.00',
            'unit_id' => Unit::query()->where('symbol', 'pcs')->value('id'),
            'tax_code' => 'VAT',
            'category' => 'Beverages',
            'barcodes' => "4791234567890\n4791234567891",
            'is_active' => '1',
        ];
    }

    public function test_owner_adds_a_product_with_opening_stock_and_its_value_is_booked(): void
    {
        [$business, $owner] = $this->makeBusiness();
        $form = $this->as($business, fn () => $this->form(['opening_qty' => '24', 'opening_cost' => '320']));

        $res = $this->actingAs($owner)->post(route('products.store'), $form)->assertSessionHasNoErrors();

        $this->as($business, function () use ($res) {
            $product = Product::query()->where('name', 'Ceylon Tea 100g')->firstOrFail();
            $res->assertRedirect(route('products.edit', $product->id));
            $variant = $product->variants()->firstOrFail();
            $this->assertSame(45000, (int) $variant->getAttribute('price_minor'));
            $this->assertSame(['4791234567890', '4791234567891'], ProductBarcode::query()->orderBy('barcode')->pluck('barcode')->all());
            $this->assertSame(24000, (int) StockLevel::query()->where('variant_id', $variant->id)->value('on_hand_milli'));
            // 24 x 320.00 = 7680.00 into Inventory, from the owner.
            $inventory = Account::query()->where('code', '1200')->value('id');
            $this->assertSame(768000, (int) JournalLine::query()->where('account_id', $inventory)->sum('debit_minor'));
            $this->assertTrue(app(TrialBalance::class)->compute()['balanced']);
        });

        $this->actingAs($owner)->get(route('products.index', ['q' => '4791234567890']))
            ->assertInertia(fn (Assert $page) => $page->component('products/index')->has('products.data', 1)->where('products.data.0.on_hand_milli', 24000));
    }

    public function test_editing_keeps_codes_unique_and_bumps_the_catalog_version(): void
    {
        [$business, $owner] = $this->makeBusiness();
        $this->as($business, fn () => $this->actingAs($owner)->post(route('products.store'), $this->form()));
        $this->as($business, fn () => $this->actingAs($owner)->post(route('products.store'), $this->form(['name' => 'Coffee', 'sku' => 'COF', 'barcodes' => '999'])));
        [$tea, $version] = $this->as($business, fn () => [Product::query()->where('name', 'Ceylon Tea 100g')->firstOrFail(), (int) $business->fresh()?->getAttribute('catalog_version')]);

        // Another product's code or barcode is refused.
        $this->as($business, fn () => $this->actingAs($owner)->put(route('products.update', $tea->id), $this->form(['sku' => 'COF']))->assertSessionHasErrors('sku'));
        $this->as($business, fn () => $this->actingAs($owner)->put(route('products.update', $tea->id), $this->form(['barcodes' => '999']))->assertSessionHasErrors('barcodes'));
        // Bad money is a form error, not a crash.
        $this->as($business, fn () => $this->actingAs($owner)->put(route('products.update', $tea->id), $this->form(['price' => '4.505']))->assertSessionHasErrors('price'));

        $this->as($business, fn () => $this->actingAs($owner)->put(route('products.update', $tea->id), $this->form(['price' => '475', 'is_active' => '0']))->assertSessionHasNoErrors());
        $this->as($business, function () use ($tea, $version, $business) {
            $variant = $tea->variants()->firstOrFail();
            $this->assertSame([47500, false], [(int) $variant->getAttribute('price_minor'), (bool) $variant->getAttribute('is_active')]);
            $this->assertGreaterThan($version, (int) $variant->getAttribute('catalog_version'));
            $this->assertSame((int) $business->fresh()?->getAttribute('catalog_version'), (int) $variant->getAttribute('catalog_version'));
        });
    }

    public function test_receiving_a_delivery_owes_the_supplier(): void
    {
        [$business, $owner] = $this->makeBusiness();
        $this->as($business, fn () => $this->actingAs($owner)->post(route('products.store'), $this->form()));
        [$tea, $back] = $this->as($business, fn () => [Product::query()->firstOrFail(), StockLocation::query()->where('name', 'Back store')->firstOrFail()]);

        $this->actingAs($owner)->post(route('products.stock', $tea->id), ['location_id' => $back->id, 'qty' => '10', 'unit_cost' => '300', 'kind' => 'receipt'])->assertSessionHasNoErrors();
        $this->actingAs($owner)->post(route('products.stock', $tea->id), ['location_id' => $back->id, 'qty' => '0', 'unit_cost' => '300', 'kind' => 'receipt'])->assertSessionHasErrors('qty');

        $this->as($business, function () {
            $payables = Account::query()->where('code', '2000')->value('id');
            $this->assertSame(300000, (int) JournalLine::query()->where('account_id', $payables)->sum('credit_minor'));
        });
        $this->actingAs($owner)->get(route('products.edit', $tea->id))
            ->assertInertia(fn (Assert $page) => $page->component('products/form')->where('product.avg_cost_minor', 30000)->has('movements', 1));
    }

    public function test_cashier_cannot_see_or_change_products_and_other_businesses_get_404(): void
    {
        [$business, $owner] = $this->makeBusiness();
        $this->as($business, fn () => $this->actingAs($owner)->post(route('products.store'), $this->form()));
        $tea = $this->as($business, fn () => Product::query()->firstOrFail());

        $cashier = $this->as($business, function () use ($business) {
            $u = User::factory()->create();
            $u->forceFill(['business_id' => $business->id])->save();
            $u->assignRole(Role::query()->where('name', 'Cashier')->firstOrFail());

            return $u;
        });
        $this->actingAs($cashier)->get(route('products.index'))->assertForbidden();
        $this->actingAs($cashier)->post(route('products.store'), [])->assertForbidden();

        [, $stranger] = $this->makeBusiness('Stranger Shop');
        $this->actingAs($stranger)->get(route('products.edit', $tea->id))->assertNotFound();
        $this->actingAs($stranger)->put(route('products.update', $tea->id), ['name' => 'x'])->assertNotFound();
    }

    public function test_sales_and_dashboard_pages_render(): void
    {
        [, $owner] = $this->makeBusiness();
        $this->actingAs($owner)->get(route('dashboard'))->assertInertia(fn (Assert $page) => $page->component('dashboard')->where('can_see_sales', true)->has('days', 7));
        $this->actingAs($owner)->get(route('sales.index'))->assertInertia(fn (Assert $page) => $page->component('sales/index')->has('sales.data', 0));
        $this->actingAs($owner)->get(route('products.create'))->assertInertia(fn (Assert $page) => $page->component('products/form')->where('product', null));
    }
}
