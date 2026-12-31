<?php

namespace Tests\Feature\Sales;

use App\Domain\Accounting\TrialBalance;
use App\Domain\Catalog\ProductCatalog;
use App\Domain\Stock\StockLedger;
use App\Licensing\Base64Url;
use App\Licensing\DeviceActivation;
use App\Licensing\LicenceIssuer;
use App\Licensing\Models\Device;
use App\Licensing\Models\LicenceLookup;
use App\Models\Account;
use App\Models\Branch;
use App\Models\Business;
use App\Models\JournalEntry;
use App\Models\JournalLine;
use App\Models\Product;
use App\Models\ProductBarcode;
use App\Models\ProductUnit;
use App\Models\ProductVariant;
use App\Models\Sale;
use App\Models\StockLevel;
use App\Models\Unit;
use App\Models\User;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

class TillSyncTest extends TestCase
{
    use RefreshDatabase;

    private Business $business;

    private User $owner;

    /** @var array{device_id: string, secret: string} */
    private array $till;

    protected function setUp(): void
    {
        parent::setUp();
        [$this->business, $this->owner] = $this->makeBusiness('Sync Shop');
        app(LicenceIssuer::class)->issue($this->business->id, 'business', now()->addYear());
        $this->till = $this->activateTill($this->business, $this->owner);
    }

    /** @return array{device_id: string, secret: string} */
    private function activateTill(Business $business, User $owner, string $name = 'Till 1'): array
    {
        $pair = sodium_crypto_sign_keypair();
        $res = $this->postJson('/api/till/activations', ['public_key' => base64_encode(sodium_crypto_sign_publickey($pair)), 'kind' => 'till'])->assertCreated();
        $branch = $this->as($business, fn () => Branch::query()->firstOrFail());
        $this->actingAs($owner)->post(route('devices.activate'), ['code' => $res->json('code'), 'branch_id' => $branch->id, 'name' => $name])->assertSessionHasNoErrors();
        $poll = $this->getJson('/api/till/activations/'.$res->json('request_id'))->assertJson(['status' => 'approved']);

        return ['device_id' => $poll->json('device_id'), 'secret' => sodium_crypto_sign_secretkey($pair)];
    }

    /**
     * @param  array<string, mixed>  $body
     * @param  array{device_id: string, secret: string}|null  $till
     */
    private function signed(string $path, array $body, ?array $till = null): TestResponse
    {
        $till ??= $this->till;
        $json = json_encode($body, JSON_THROW_ON_ERROR);
        $ts = time();
        $nonce = Str::random(24);
        $message = implode("\n", ['shopx-device:v1', 'POST', $path, (string) $ts, $nonce, hash('sha256', $json)]);

        return $this->call('POST', $path, [], [], [], [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_ACCEPT' => 'application/json',
            'HTTP_X_DEVICE_ID' => $till['device_id'],
            'HTTP_X_DEVICE_TIMESTAMP' => (string) $ts,
            'HTTP_X_DEVICE_NONCE' => $nonce,
            'HTTP_X_DEVICE_SIGNATURE' => Base64Url::encode(sodium_crypto_sign_detached($message, $till['secret'])),
        ], $json);
    }

    private function product(string $name, string $sku, int $priceMinor, array $barcodes = [], ?Business $business = null): ProductVariant
    {
        return $this->as($business ?? $this->business, function () use ($name, $sku, $priceMinor, $barcodes) {
            $product = app(ProductCatalog::class)->save([
                'name' => $name, 'sku' => $sku, 'price_minor' => $priceMinor, 'tax_code' => 'VAT',
                'unit_id' => (string) Unit::query()->where('symbol', 'pcs')->value('id'), 'barcodes' => $barcodes,
            ]);

            return $product->variants()->firstOrFail();
        });
    }

    private function receive(ProductVariant $v, int $qtyMilli, int $costMinor): void
    {
        $this->as($this->business, fn () => app(ProductCatalog::class)->receiveStock($v, $this->location()->id, $qtyMilli, $costMinor, opening: true));
    }

    /**
     * @param  list<array{0: ProductVariant, 1: int, 2?: int, 3?: int}>  $lines  variant, qty_milli, unit price, discount
     * @param  list<array{0: string, 1: int}>  $payments
     * @return array<string, mixed>
     */
    private function sale(array $lines, array $payments, ?int $tillTotal = null, ?string $id = null, string $soldAt = 'now'): array
    {
        $out = [];
        $total = 0;
        foreach ($lines as $i => $l) {
            $price = $l[2] ?? (int) $l[0]->getAttribute('price_minor');
            $disc = $l[3] ?? 0;
            $out[] = ['line_no' => $i + 1, 'variant_id' => $l[0]->id, 'product_unit_id' => null, 'qty_milli' => $l[1], 'unit_price_minor' => $price, 'discount_minor' => $disc];
            $total += intdiv($price * $l[1] + 500, 1000) - $disc;
        }

        return [
            'id' => $id ?? (string) Str::uuid7(),
            'number' => 'MAIN-01-'.str_pad((string) random_int(1, 999999), 6, '0', STR_PAD_LEFT),
            'sold_at' => now()->parse($soldAt)->toIso8601ZuluString(),
            'lines' => $out,
            'payments' => array_map(fn ($p) => ['method' => $p[0], 'amount_minor' => $p[1]], $payments),
            'total_minor' => $tillTotal ?? $total,
        ];
    }

    /** @return array<string, array{debit: int, credit: int}> */
    private function journalFor(string $saleId): array
    {
        return $this->as($this->business, function () use ($saleId) {
            $entry = JournalEntry::query()->where('source_id', $saleId)->firstOrFail();
            $codes = Account::query()->pluck('code', 'id');
            $out = [];
            foreach (JournalLine::query()->where('journal_entry_id', $entry->id)->get() as $l) {
                $code = (string) $codes[$l->getAttribute('account_id')];
                $out[$code] ??= ['debit' => 0, 'credit' => 0];
                $out[$code]['debit'] += (int) $l->getAttribute('debit_minor');
                $out[$code]['credit'] += (int) $l->getAttribute('credit_minor');
            }
            ksort($out);

            return $out;
        });
    }

    public function test_catalog_sync_sends_changes_after_the_tills_version_only(): void
    {
        $tea = $this->product('Ceylon Tea 100g', 'TEA-100', 45000, ['4791234567890']);
        $this->product('Coconut 1pc', 'COC-1', 12000);

        $first = $this->signed('/api/till/catalog', ['since' => 0])->assertOk();
        $first->assertJsonPath('business.name', 'Sync Shop')->assertJsonPath('branch.code', 'MAIN')->assertJsonPath('device.number', 1);
        $this->assertCount(2, $first->json('variants'));
        $this->assertFalse($first->json('has_more'));
        $this->assertSame('4791234567890', $first->json('variants.0.barcodes.0.barcode'));
        $this->assertSame(1800, collect($first->json('tax_rates'))->firstWhere('code', 'VAT')['rate_bp']);
        $version = $first->json('version');

        // Nothing changed: nothing comes back.
        $this->assertCount(0, $this->signed('/api/till/catalog', ['since' => $version])->json('variants'));

        // A price change and a deactivation are both sent; untouched products are not.
        $this->as($this->business, fn () => app(ProductCatalog::class)->save([
            'name' => 'Ceylon Tea 100g', 'sku' => 'TEA-100', 'price_minor' => 47500, 'tax_code' => 'VAT',
            'unit_id' => (string) Unit::query()->where('symbol', 'pcs')->value('id'), 'barcodes' => ['4791234567890'], 'is_active' => false,
        ], Product::query()->whereKey($tea->getAttribute('product_id'))->firstOrFail()));
        $delta = $this->signed('/api/till/catalog', ['since' => $version])->assertOk();
        $this->assertSame([['TEA-100', 47500, false]], collect($delta->json('variants'))->map(fn ($v) => [$v['sku'], $v['price_minor'], $v['is_active']])->all());
    }

    public function test_catalog_pages_and_never_shows_another_business(): void
    {
        foreach (range(1, 5) as $i) {
            $this->product("Item {$i}", "IT-{$i}", 1000 * $i);
        }
        [$other] = $this->makeBusiness('Other Shop');
        $this->product('Secret item', 'SECRET', 99, [], $other);

        $page1 = $this->signed('/api/till/catalog', ['since' => 0, 'limit' => 3])->assertOk();
        $this->assertCount(3, $page1->json('variants'));
        $this->assertTrue($page1->json('has_more'));
        $page2 = $this->signed('/api/till/catalog', ['since' => $page1->json('version'), 'limit' => 3])->assertOk();
        $this->assertCount(2, $page2->json('variants'));
        $this->assertFalse($page2->json('has_more'));

        $skus = collect([...$page1->json('variants'), ...$page2->json('variants')])->pluck('sku');
        $this->assertSame(['IT-1', 'IT-2', 'IT-3', 'IT-4', 'IT-5'], $skus->sort()->values()->all());
    }

    public function test_pack_barcodes_carry_their_factor_and_price(): void
    {
        $soap = $this->product('Soap', 'SOAP', 10000);
        $pack = $this->as($this->business, function () use ($soap) {
            $unit = Unit::query()->create(['name' => 'Pack of 6', 'symbol' => 'pk6']);
            $pack = ProductUnit::query()->create(['variant_id' => $soap->id, 'unit_id' => $unit->id, 'factor_milli' => 6000, 'price_minor' => 55000]);
            ProductBarcode::query()->create(['variant_id' => $soap->id, 'product_unit_id' => $pack->id, 'barcode' => 'PACK6']);

            return $pack;
        });
        $catalog = $this->signed('/api/till/catalog', ['since' => 0])->assertOk();
        $this->assertSame(['barcode' => 'PACK6', 'product_unit_id' => $pack->id, 'factor_milli' => 6000, 'price_minor' => 55000, 'unit_symbol' => 'pk6'], $catalog->json('variants.0.barcodes.0'));

        // Selling one pack moves six pieces of stock.
        $this->receive($soap, 20_000, 7000);
        $sale = $this->sale([[$soap, 1000, 55000]], [['cash', 55000]]);
        $sale['lines'][0]['product_unit_id'] = $pack->id;
        $this->signed('/api/till/sales', ['sales' => [$sale]])->assertOk()->assertJsonPath('results.0.status', 'accepted');
        $this->as($this->business, fn () => $this->assertSame(14_000, (int) StockLevel::query()->where('variant_id', $soap->id)->value('on_hand_milli')));
    }

    public function test_sale_moves_stock_and_books_cash_revenue_tax_and_cost(): void
    {
        $tea = $this->product('Tea', 'TEA', 11800); // 118.00 including 18% VAT
        $this->receive($tea, 10_000, 6000);

        $sale = $this->sale([[$tea, 2000]], [['cash', 30000]]);
        $res = $this->signed('/api/till/sales', ['sales' => [$sale]])->assertOk();
        $res->assertJsonPath('results.0', ['id' => $sale['id'], 'status' => 'accepted', 'flags' => []]);

        $this->as($this->business, function () use ($sale, $tea) {
            $s = Sale::query()->with('lines', 'payments')->findOrFail($sale['id']);
            $this->assertSame([23600, 0, 3600, 23600, 30000, 6400], [$s->gross_minor, $s->discount_minor, $s->tax_minor, $s->total_minor, $s->paid_minor, $s->change_minor]);
            $this->assertSame(8000, (int) StockLevel::query()->where('variant_id', $tea->id)->value('on_hand_milli'));
            $this->assertSame([], app(StockLedger::class)->mismatches());
            $this->assertTrue(app(TrialBalance::class)->compute()['balanced']);
        });
        $this->assertSame([
            '1000' => ['debit' => 23600, 'credit' => 0],  // cash kept after change
            '1200' => ['debit' => 0, 'credit' => 12000],  // inventory out at average cost
            '2100' => ['debit' => 0, 'credit' => 3600],   // VAT is a liability
            '4000' => ['debit' => 0, 'credit' => 20000],  // revenue net of tax
            '5000' => ['debit' => 12000, 'credit' => 0],
        ], $this->journalFor($sale['id']));
    }

    public function test_resending_a_sale_never_records_it_twice(): void
    {
        $tea = $this->product('Tea', 'TEA', 10000);
        $this->receive($tea, 10_000, 5000);
        $sale = $this->sale([[$tea, 1000]], [['cash', 10000]]);

        $this->signed('/api/till/sales', ['sales' => [$sale]])->assertJsonPath('results.0.status', 'accepted');
        // The response was lost, so the till sends it again, twice.
        $this->signed('/api/till/sales', ['sales' => [$sale, $sale]])
            ->assertJsonPath('results.0.status', 'duplicate')->assertJsonPath('results.1.status', 'duplicate');

        // Same id, different content: refused, and nothing changes.
        $tampered = $sale;
        $tampered['lines'][0]['qty_milli'] = 5000;
        $this->signed('/api/till/sales', ['sales' => [$tampered]])->assertJsonPath('results.0.status', 'conflict');

        $this->as($this->business, function () use ($tea) {
            $this->assertSame(1, Sale::query()->count());
            $this->assertSame(1, JournalEntry::query()->where('source_type', 'sale')->count());
            $this->assertSame(9000, (int) StockLevel::query()->where('variant_id', $tea->id)->value('on_hand_milli'));
        });
    }

    public function test_server_recalculates_and_flags_disagreements(): void
    {
        $milk = $this->product('Milk', 'MILK', 50000);
        // The till charged an old price (offline) and claims a total that does not add up.
        $sale = $this->sale([[$milk, 1000, 48000]], [['cash', 50000]], tillTotal: 40000);
        $res = $this->signed('/api/till/sales', ['sales' => [$sale]])->assertOk();
        $this->assertEqualsCanonicalizing(['price_differs', 'total_differs', 'went_negative'], $res->json('results.0.flags'));

        $this->as($this->business, function () use ($sale) {
            $s = Sale::query()->with('lines')->findOrFail($sale['id']);
            // Booked at the price the customer paid, computed by the server.
            $this->assertSame([48000, 40000, 2000], [$s->total_minor, $s->till_total_minor, $s->change_minor]);
            $this->assertSame(50000, $s->lines->first()?->catalog_price_minor);
            $this->assertTrue(app(TrialBalance::class)->compute()['balanced']);
        });
    }

    public function test_split_payment_with_discount_gives_change_only_from_cash(): void
    {
        $rice = $this->product('Rice 5kg', 'RICE', 150000);
        $this->receive($rice, 5000, 100000);
        // 1500.00 less 100.00 discount = 1400.00: 1000.00 card + 500.00 cash, 100.00 change.
        $sale = $this->sale([[$rice, 1000, 150000, 10000]], [['card', 100000], ['cash', 50000]]);
        $this->signed('/api/till/sales', ['sales' => [$sale]])->assertJsonPath('results.0.status', 'accepted');

        $journal = $this->journalFor($sale['id']);
        $this->assertSame(40000, $journal['1000']['debit']);
        $this->assertSame(100000, $journal['1400']['debit']);
        $this->assertSame(10000, $journal['4100']['debit']);
        $this->assertSame(128644, $journal['4000']['credit']); // 1500.00 less the tax inside the discounted 1400.00
        $this->assertSame(21356, $journal['2100']['credit']);
    }

    public function test_bad_sales_are_rejected_alone_and_the_rest_of_the_batch_is_kept(): void
    {
        $tea = $this->product('Tea', 'TEA', 10000);
        [$other] = $this->makeBusiness('Other Shop');
        $foreign = $this->product('Foreign', 'FOREIGN', 100, [], $other);

        $good = $this->sale([[$tea, 1000]], [['cash', 10000]]);
        $notOurs = $this->sale([[$foreign, 1000]], [['cash', 100]]);
        $broken = $this->sale([[$tea, 1000]], [['cheque', 10000]]);
        $negative = $this->sale([[$tea, -1000]], []);

        $res = $this->signed('/api/till/sales', ['sales' => [$good, $notOurs, $broken, $negative]])->assertOk();
        $this->assertSame(['accepted', 'rejected', 'rejected', 'rejected'], collect($res->json('results'))->pluck('status')->all());
        $this->assertStringContainsString('not in this business', $res->json('results.1.error'));
        $this->as($other, fn () => $this->assertSame(0, Sale::query()->count()));
    }

    public function test_a_blocked_till_still_delivers_its_finished_sales_but_gets_no_catalog(): void
    {
        $tea = $this->product('Tea', 'TEA', 10000);
        Device::query()->whereKey($this->till['device_id'])->update(['status' => 'blocked']);

        $this->signed('/api/till/catalog', ['since' => 0])->assertForbidden()->assertJsonPath('reason', 'device_blocked');
        $this->signed('/api/till/sales', ['sales' => [$this->sale([[$tea, 1000]], [['cash', 10000]])]])
            ->assertOk()->assertJsonPath('results.0.status', 'accepted');
    }

    public function test_sale_just_after_midnight_in_colombo_is_booked_on_that_day(): void
    {
        $this->travelTo(now()->parse('2026-12-31T18:45:00Z')); // 00:15 on 1 January in Colombo
        $tea = $this->product('Tea', 'TEA', 10000);
        $sale = $this->sale([[$tea, 1000]], [['cash', 10000]], soldAt: '2026-12-31T18:40:00Z');
        $this->signed('/api/till/sales', ['sales' => [$sale]])->assertJsonPath('results.0.status', 'accepted');

        $date = $this->as($this->business, fn () => JournalEntry::query()->where('source_id', $sale['id'])->value('entry_date'));
        $this->assertStringStartsWith('2027-01-01', (string) $date);
    }

    public function test_a_till_clock_in_the_future_cannot_date_a_sale_ahead(): void
    {
        $tea = $this->product('Tea', 'TEA', 10000);
        $sale = $this->sale([[$tea, 1000]], [['cash', 10000]], soldAt: '+3 days');
        $this->signed('/api/till/sales', ['sales' => [$sale]])->assertJsonPath('results.0.status', 'accepted');
        $this->as($this->business, fn () => $this->assertTrue(Sale::query()->findOrFail($sale['id'])->sold_at->lessThanOrEqualTo(now())));
    }

    public function test_finished_sales_cannot_be_edited_or_deleted(): void
    {
        $tea = $this->product('Tea', 'TEA', 10000);
        $sale = $this->sale([[$tea, 1000]], [['cash', 10000]]);
        $this->signed('/api/till/sales', ['sales' => [$sale]])->assertJsonPath('results.0.status', 'accepted');

        $this->expectException(QueryException::class);
        DB::transaction(fn () => DB::table('sales')->where('id', $sale['id'])->update(['total_minor' => 1]));
    }

    public function test_unblocking_needs_a_free_seat(): void
    {
        $licence = LicenceLookup::forBusiness($this->business->id);
        $licence->forceFill(['limits' => ['branches' => 1, 'tills' => 1, 'phones' => 0]])->save();
        $first = Device::query()->findOrFail($this->till['device_id']);

        $this->actingAs($this->owner)->post(route('devices.block', $first->id))->assertRedirect();
        $second = $this->activateTill($this->business, $this->owner, 'Till 2');
        $this->assertSame(2, Device::query()->findOrFail($second['device_id'])->number);

        // Both tills would be active on a one-till licence: refused.
        $this->actingAs($this->owner)->post(route('devices.unblock', $first->id))->assertSessionHasErrors('licence');
        $this->assertSame('blocked', $first->fresh()?->status);

        $this->actingAs($this->owner)->post(route('devices.block', $second['device_id']));
        $this->actingAs($this->owner)->post(route('devices.unblock', $first->id))->assertSessionHasNoErrors();
        $this->assertSame('active', $first->fresh()?->status);
        $this->assertSame(1, app(DeviceActivation::class)->ensureNumber($first));
    }
}
