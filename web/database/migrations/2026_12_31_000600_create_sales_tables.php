<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Phase 2: sales synced from tills, and what tills need to sync.
 *
 * - sales / sale_lines / sale_payments are append-only (rule 5). A sale's id is
 *   the UUIDv7 the till made offline, so a resend is recognised, never
 *   recorded twice (rule 6). Totals are the server's own recalculation (rule 2).
 * - catalog_version: every change a till must see takes the next number from
 *   businesses.catalog_version under a row lock, so a till that asks for
 *   "everything after N" can never miss a change committed out of order.
 * - lic_devices.number: a short per-licence number for receipt numbers
 *   (MAIN-01-000123).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('businesses', function (Blueprint $table) {
            $table->unsignedBigInteger('catalog_version')->default(0);
        });

        Schema::table('product_variants', function (Blueprint $table) {
            $table->unsignedBigInteger('catalog_version')->default(0);
            $table->index(['business_id', 'catalog_version']);
        });

        // Products made before versions existed get numbers too, or tills (which ask for "after 0") would never see them.
        foreach (DB::table('businesses')->pluck('id') as $businessId) {
            $n = 0;
            foreach (DB::table('product_variants')->where('business_id', $businessId)->orderBy('created_at')->orderBy('id')->pluck('id') as $variantId) {
                DB::table('product_variants')->where('id', $variantId)->update(['catalog_version' => ++$n]);
            }
            DB::table('businesses')->where('id', $businessId)->update(['catalog_version' => $n]);
        }

        Schema::table('lic_devices', function (Blueprint $table) {
            $table->unsignedSmallInteger('number')->nullable();
            $table->unique(['licence_id', 'number']);
        });

        Schema::create('sales', function (Blueprint $table) {
            $table->uuid('id')->primary(); // made by the till
            $table->foreignUuid('business_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('branch_id')->constrained();
            $table->foreignUuid('location_id')->constrained('stock_locations');
            $table->uuid('device_id')->index(); // lic_devices; no FK, licensing stays separable
            $table->string('number', 40);
            $table->timestamp('sold_at');
            $table->bigInteger('gross_minor');    // tax-inclusive, before discounts
            $table->bigInteger('discount_minor');
            $table->bigInteger('tax_minor');
            $table->bigInteger('total_minor');    // gross - discount, what the customer owes
            $table->bigInteger('paid_minor');     // tendered across payments
            $table->bigInteger('change_minor');
            $table->bigInteger('till_total_minor'); // what the till said; kept to spot disagreement
            $table->json('flags');                 // price_differs, total_differs, paid_short, went_negative
            $table->boolean('flagged')->default(false); // any flag: listed under "Needs a look"
            $table->char('payload_hash', 64);
            $table->uuid('journal_entry_id')->nullable();
            $table->timestamp('received_at');
            $table->timestamp('created_at');
            $table->index(['business_id', 'sold_at']);
            $table->index(['business_id', 'number']);
            $table->index(['business_id', 'flagged', 'sold_at']);
        });

        Schema::create('sale_lines', function (Blueprint $table) {
            $table->id();
            $table->foreignUuid('business_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('sale_id')->constrained();
            $table->unsignedSmallInteger('line_no');
            $table->foreignUuid('variant_id')->constrained('product_variants');
            $table->foreignUuid('product_unit_id')->nullable()->constrained('product_units');
            $table->string('name');
            $table->bigInteger('qty_milli');          // in the unit sold (piece, pack, kg)
            $table->bigInteger('base_qty_milli');     // in the product's base unit; what stock moves by
            $table->bigInteger('unit_price_minor');   // price the till charged
            $table->bigInteger('catalog_price_minor'); // server price at the time it received the sale
            $table->bigInteger('gross_minor');
            $table->bigInteger('discount_minor');
            $table->bigInteger('net_minor');
            $table->string('tax_code', 20)->nullable();
            $table->unsignedInteger('tax_rate_bp');
            $table->bigInteger('tax_minor');
            $table->bigInteger('unit_cost_minor');
            $table->bigInteger('cost_minor');
            $table->unique(['sale_id', 'line_no']);
        });

        Schema::create('sale_payments', function (Blueprint $table) {
            $table->id();
            $table->foreignUuid('business_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('sale_id')->constrained();
            $table->string('method', 20); // cash | card | qr
            $table->bigInteger('amount_minor');
            $table->string('reference', 100)->nullable();
        });

        $tables = ['sales', 'sale_lines', 'sale_payments'];
        if (DB::getDriverName() === 'pgsql') {
            foreach ($tables as $t) {
                DB::unprepared("CREATE TRIGGER {$t}_append_only BEFORE UPDATE OR DELETE ON {$t} FOR EACH ROW EXECUTE FUNCTION shopx_forbid_change();");
            }
        } elseif (DB::getDriverName() === 'sqlite') {
            foreach ($tables as $t) {
                DB::unprepared("CREATE TRIGGER {$t}_no_update BEFORE UPDATE ON {$t} BEGIN SELECT RAISE(ABORT, '{$t} is append-only'); END;");
                DB::unprepared("CREATE TRIGGER {$t}_no_delete BEFORE DELETE ON {$t} BEGIN SELECT RAISE(ABORT, '{$t} is append-only'); END;");
            }
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('sale_payments');
        Schema::dropIfExists('sale_lines');
        Schema::dropIfExists('sales');
        Schema::table('lic_devices', function (Blueprint $table) {
            $table->dropUnique(['licence_id', 'number']);
            $table->dropColumn('number');
        });
        Schema::table('product_variants', function (Blueprint $table) {
            $table->dropIndex(['business_id', 'catalog_version']);
            $table->dropColumn('catalog_version');
        });
        Schema::table('businesses', function (Blueprint $table) {
            $table->dropColumn('catalog_version');
        });
    }
};
