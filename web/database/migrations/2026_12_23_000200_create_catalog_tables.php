<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Products, variants, units and barcodes.
 *
 * Units of measure:
 *   - money is integer minor units (cents), column suffix _minor
 *   - quantity is integer thousandths of the base unit, suffix _milli
 *   - rates are basis points (1% = 100), suffix _bp
 * Stock is held per variant (a single product has exactly one variant).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('tax_rates', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('business_id')->constrained()->cascadeOnDelete();
            $table->string('code', 20); // e.g. VAT, SSCL, EXEMPT
            $table->string('name');
            $table->unsignedInteger('rate_bp');
            $table->date('starts_on');
            $table->date('ends_on')->nullable();
            $table->timestamps();
            $table->index(['business_id', 'code', 'starts_on']);
        });

        Schema::create('units', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('business_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->string('symbol', 10);
            $table->boolean('allows_fraction')->default(false); // kg yes, piece no
            $table->timestamps();
            $table->unique(['business_id', 'symbol']);
        });

        Schema::create('categories', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('business_id')->constrained()->cascadeOnDelete();
            $table->uuid('parent_id')->nullable();
            $table->string('name');
            $table->timestamps();
        });
        // Self-reference added after the table (and its primary key) exist; PostgreSQL requires it.
        Schema::table('categories', function (Blueprint $table) {
            $table->foreign('parent_id')->references('id')->on('categories')->nullOnDelete();
        });

        Schema::create('brands', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('business_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->timestamps();
            $table->unique(['business_id', 'name']);
        });

        Schema::create('products', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('business_id')->constrained()->cascadeOnDelete();
            $table->string('type', 10)->default('single'); // single | variable | combo
            $table->string('name');
            $table->string('internal_code')->nullable();
            $table->foreignUuid('category_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignUuid('brand_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignUuid('base_unit_id')->constrained('units');
            $table->string('tax_code', 20)->nullable();
            $table->boolean('track_batches')->default(false);
            $table->boolean('track_serials')->default(false);
            $table->boolean('is_active')->default(true);
            $table->timestamps();
            $table->unique(['business_id', 'internal_code']);
        });

        Schema::create('product_variants', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('business_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('product_id')->constrained()->cascadeOnDelete();
            $table->string('sku'); // variant code
            $table->string('name')->nullable(); // e.g. "M / Blue"
            $table->json('attributes')->nullable(); // {"size":"M","colour":"Blue"}
            $table->bigInteger('price_minor');
            $table->bigInteger('avg_cost_minor')->default(0);
            $table->boolean('is_active')->default(true);
            $table->timestamps();
            $table->unique(['business_id', 'sku']);
        });

        // Pack / carton / piece conversion: factor_milli base units per one of this unit.
        Schema::create('product_units', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('business_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('variant_id')->constrained('product_variants')->cascadeOnDelete();
            $table->foreignUuid('unit_id')->constrained('units');
            $table->unsignedBigInteger('factor_milli');
            $table->bigInteger('price_minor')->nullable(); // null = factor * variant price
            $table->timestamps();
            $table->unique(['variant_id', 'unit_id']);
        });

        Schema::create('product_barcodes', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('business_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('variant_id')->constrained('product_variants')->cascadeOnDelete();
            $table->foreignUuid('product_unit_id')->nullable()->constrained('product_units')->cascadeOnDelete();
            $table->string('barcode', 64);
            $table->timestamps();
            $table->unique(['business_id', 'barcode']);
        });

        Schema::create('combo_components', function (Blueprint $table) {
            $table->id();
            $table->foreignUuid('business_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('combo_variant_id')->constrained('product_variants')->cascadeOnDelete();
            $table->foreignUuid('component_variant_id')->constrained('product_variants');
            $table->unsignedBigInteger('qty_milli');
            $table->unique(['combo_variant_id', 'component_variant_id']);
        });
    }

    public function down(): void
    {
        foreach (['combo_components', 'product_barcodes', 'product_units', 'product_variants', 'products', 'brands', 'categories', 'units', 'tax_rates'] as $t) {
            Schema::dropIfExists($t);
        }
    }
};
