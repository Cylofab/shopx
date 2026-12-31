<?php

namespace Tests\Feature\Tenancy;

use App\Domain\Stock\MovementKind;
use App\Domain\Stock\StockChange;
use App\Domain\Stock\StockLedger;
use App\Licensing\DeviceActivation;
use App\Licensing\LicenceIssuer;
use App\Models\Account;
use App\Models\Branch;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\Role;
use App\Models\StockMovement;
use App\Models\Unit;
use App\Tenancy\BelongsToBusiness;
use App\Tenancy\CrossTenantWrite;
use App\Tenancy\MissingTenantContext;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

/**
 * Rule 1: one business can never see another's data. Runs on every release.
 */
class TenantIsolationTest extends TestCase
{
    use RefreshDatabase;

    public function test_every_model_on_a_business_table_is_tenant_scoped(): void
    {
        $unscoped = [];
        foreach (glob(app_path('Models/*.php')) as $file) {
            $class = 'App\\Models\\'.basename($file, '.php');
            if (! is_subclass_of($class, Model::class)) {
                continue;
            }
            /** @var Model $model */
            $model = new $class;
            if (Schema::hasColumn($model->getTable(), 'business_id') && ! in_array(BelongsToBusiness::class, class_uses_recursive($class), true)) {
                $unscoped[] = $class;
            }
        }
        // User is looked up by the login screen before any business is known; it is filtered by hand.
        $this->assertSame(['App\\Models\\User'], $unscoped);
    }

    public function test_queries_without_a_business_fail_closed(): void
    {
        $this->makeBusiness();
        $this->expectException(MissingTenantContext::class);
        Product::query()->count();
    }

    public function test_a_business_sees_only_its_own_rows(): void
    {
        [$a] = $this->makeBusiness('Shop A');
        [$b] = $this->makeBusiness('Shop B');

        $bVariant = $this->as($b, function () {
            $v = $this->makeVariant(sku: 'B-ONLY');
            app(StockLedger::class)->record(new StockChange($v->id, $this->location()->id, 5000, MovementKind::Opening, 'b-open', unitCostMinor: 100));

            return $v;
        });

        $this->as($a, function () use ($a, $bVariant) {
            $this->makeVariant(sku: 'A-ONLY');
            $this->assertSame(['A-ONLY'], ProductVariant::query()->pluck('sku')->all());
            $this->assertSame(0, StockMovement::query()->count());
            $this->assertCount(1, Branch::query()->get());
            $this->assertSame(3, Role::query()->count());
            $this->assertTrue(Account::query()->get()->every(fn (Account $acc) => $acc->business_id === $a->id));
            $this->assertNull(ProductVariant::query()->find($bVariant->id));
        });
    }

    public function test_cannot_write_into_another_business(): void
    {
        [$a] = $this->makeBusiness('Shop A');
        [$b] = $this->makeBusiness('Shop B');

        $this->as($a, function () use ($b) {
            $unit = Unit::query()->firstOrFail()->id;

            // business_id is not mass-assignable: it is stamped from the current business.
            $p = Product::query()->create(['business_id' => $b->id, 'name' => 'x', 'base_unit_id' => $unit]);
            $this->assertNotSame($b->id, $p->business_id);

            try {
                (new Product)->forceFill(['business_id' => $b->id, 'name' => 'y', 'base_unit_id' => $unit])->save();
                $this->fail('Created a row in another business');
            } catch (CrossTenantWrite) {
            }

            $this->expectException(CrossTenantWrite::class);
            $p->forceFill(['business_id' => $b->id])->save();
        });
    }

    public function test_stock_of_another_business_cannot_be_moved(): void
    {
        [$a] = $this->makeBusiness('Shop A');
        [$b] = $this->makeBusiness('Shop B');
        [$bVariant, $bLoc] = $this->as($b, fn () => [$this->makeVariant(), $this->location()]);
        $aLoc = $this->as($a, fn () => $this->location());

        foreach ([[$bVariant->id, $aLoc->id], [$this->as($a, fn () => $this->makeVariant('100', 'A1'))->id, $bLoc->id]] as [$variantId, $locId]) {
            try {
                $this->as($a, fn () => app(StockLedger::class)->record(new StockChange($variantId, $locId, 1000, MovementKind::Opening, uniqid(), unitCostMinor: 1)));
                $this->fail('Cross-tenant stock movement was accepted.');
            } catch (ModelNotFoundException) {
                $this->addToAssertionCount(1);
            }
        }
    }

    public function test_owner_cannot_reach_another_business_through_http(): void
    {
        [$a, $ownerA] = $this->makeBusiness('Shop A');
        [$b] = $this->makeBusiness('Shop B');
        $licenceB = app(LicenceIssuer::class)->issueTrial($b->id);
        app(LicenceIssuer::class)->issueTrial($a->id);
        $branchB = $this->as($b, fn () => Branch::query()->firstOrFail());

        $key = base64_encode(sodium_crypto_sign_publickey(sodium_crypto_sign_keypair()));
        ['code' => $code] = app(DeviceActivation::class)->request($key, 'till');
        ['device' => $deviceB] = app(DeviceActivation::class)->approve($code, $licenceB, $branchB->id, 'B till', 1);

        // Blocking B's till as A's owner is "not found".
        $this->actingAs($ownerA)->post(route('devices.block', $deviceB))->assertNotFound();
        $this->assertSame('active', $deviceB->fresh()->status);

        // Activating onto B's branch is "not found".
        ['code' => $code2] = app(DeviceActivation::class)->request(base64_encode(sodium_crypto_sign_publickey(sodium_crypto_sign_keypair())), 'till');
        $this->actingAs($ownerA)->post(route('devices.activate'), ['code' => $code2, 'branch_id' => $branchB->id, 'name' => 'sneaky'])->assertNotFound();

        // A's device list does not include B's till.
        $this->actingAs($ownerA)->get(route('devices.index'))
            ->assertOk()
            ->assertInertia(fn ($page) => $page->component('devices/index')->has('devices', 0));
    }
}
