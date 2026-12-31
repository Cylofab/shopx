<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Stock ledger (append-only) and the on-hand cache it maintains.
 *
 * Rule 3: stock changes through one route only (App\Domain\Stock\StockLedger)
 * and every change leaves a permanent record. stock_levels must always equal
 * SUM(stock_movements.qty_milli) per variant+location: `php artisan stock:verify`.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('stock_movements', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('business_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('variant_id')->constrained('product_variants');
            $table->foreignUuid('location_id')->constrained('stock_locations');
            $table->bigInteger('qty_milli'); // signed: + in, - out
            $table->bigInteger('unit_cost_minor');
            $table->string('kind', 30);
            $table->string('reason')->nullable();
            $table->string('reference_type', 50)->nullable();
            $table->uuid('reference_id')->nullable();
            $table->uuid('transfer_group_id')->nullable();
            $table->string('idempotency_key', 100);
            $table->char('payload_hash', 64);
            $table->boolean('went_negative')->default(false); // listed for manager review
            $table->foreignId('user_id')->nullable()->constrained();
            $table->timestamp('occurred_at');
            $table->timestamp('created_at');
            $table->unique(['business_id', 'idempotency_key']);
            $table->index(['variant_id', 'location_id']);
        });

        Schema::create('stock_levels', function (Blueprint $table) {
            $table->id();
            $table->foreignUuid('business_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('variant_id')->constrained('product_variants');
            $table->foreignUuid('location_id')->constrained('stock_locations');
            $table->bigInteger('on_hand_milli')->default(0);
            $table->bigInteger('avg_cost_minor')->default(0);
            $table->timestamps();
            $table->unique(['variant_id', 'location_id']);
        });

        if (DB::getDriverName() === 'pgsql') {
            DB::unprepared(<<<'SQL'
                CREATE OR REPLACE FUNCTION shopx_forbid_change() RETURNS trigger AS $$
                BEGIN
                    RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
                END;
                $$ LANGUAGE plpgsql;

                CREATE TRIGGER stock_movements_append_only
                    BEFORE UPDATE OR DELETE ON stock_movements
                    FOR EACH ROW EXECUTE FUNCTION shopx_forbid_change();
            SQL);
        } elseif (DB::getDriverName() === 'sqlite') {
            DB::unprepared("CREATE TRIGGER stock_movements_no_update BEFORE UPDATE ON stock_movements BEGIN SELECT RAISE(ABORT, 'stock_movements is append-only'); END;");
            DB::unprepared("CREATE TRIGGER stock_movements_no_delete BEFORE DELETE ON stock_movements BEGIN SELECT RAISE(ABORT, 'stock_movements is append-only'); END;");
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('stock_levels');
        Schema::dropIfExists('stock_movements');
    }
};
