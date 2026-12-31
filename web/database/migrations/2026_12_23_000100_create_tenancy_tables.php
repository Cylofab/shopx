<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Businesses (tenants), branches, stock areas, and roles.
 *
 * Every business-owned table carries business_id and is read through the
 * BelongsToBusiness global scope (app/Tenancy). Users with business_id NULL
 * are vendor staff and only reach business data through an explicit bypass.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('businesses', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('name');
            $table->string('slug')->unique();
            $table->char('country', 2)->default('LK');
            $table->char('currency', 3)->default('LKR');
            $table->string('timezone')->default('Asia/Colombo');
            $table->string('vat_number')->nullable();
            $table->timestamps();
        });

        Schema::create('branches', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('business_id')->constrained()->cascadeOnDelete();
            $table->string('code', 20);
            $table->string('name');
            $table->string('address')->nullable();
            $table->string('price_group')->nullable();
            $table->json('receipt_settings')->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamps();
            $table->unique(['business_id', 'code']);
        });

        Schema::create('stock_locations', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('business_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('branch_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->string('kind', 20)->default('floor'); // floor | back_store | damaged | supplier_return
            $table->timestamps();
            $table->unique(['branch_id', 'name']);
        });

        Schema::table('users', function (Blueprint $table) {
            $table->foreignUuid('business_id')->nullable()->after('id')->constrained()->cascadeOnDelete();
            $table->boolean('is_vendor_staff')->default(false)->after('business_id');
            $table->string('locale', 5)->default('en')->after('email'); // en | si | ta
        });

        Schema::create('roles', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('business_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            // Three parts, as in the plan: web, phone app, till approvals.
            $table->json('web_permissions');
            $table->json('phone_permissions');
            $table->json('approvals'); // {action: {methods: [...], max_percent_bp?, max_amount_minor?, self_approve?}}
            $table->timestamps();
            $table->unique(['business_id', 'name']);
        });

        Schema::create('role_user', function (Blueprint $table) {
            $table->id();
            $table->foreignUuid('business_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('role_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('branch_id')->nullable()->constrained()->cascadeOnDelete(); // null = all branches
            $table->timestamps();
            $table->unique(['role_id', 'user_id', 'branch_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('role_user');
        Schema::dropIfExists('roles');
        Schema::table('users', function (Blueprint $table) {
            $table->dropConstrainedForeignId('business_id');
            $table->dropColumn(['is_vendor_staff', 'locale']);
        });
        Schema::dropIfExists('stock_locations');
        Schema::dropIfExists('branches');
        Schema::dropIfExists('businesses');
    }
};
