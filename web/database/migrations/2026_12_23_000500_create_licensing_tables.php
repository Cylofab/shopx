<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Licence server tables (lic_*).
 *
 * Kept apart from shop business data: no foreign keys into business tables,
 * so this module can move to its own database and service. business_id and
 * branch_id are plain references.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('lic_licences', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('licence_number', 30)->unique();
            $table->uuid('business_id')->index();
            $table->string('plan', 20); // starter | business | enterprise
            $table->json('addons');
            $table->json('limits'); // {branches, tills, phones}
            $table->boolean('is_trial')->default(false);
            $table->timestamp('starts_at');
            $table->timestamp('ends_at');
            $table->timestamp('updates_until')->nullable(); // one-time purchase customers
            $table->unsignedSmallInteger('grace_days')->default(14);
            $table->unsignedSmallInteger('warning_days')->default(14);
            $table->timestamp('suspended_at')->nullable();
            $table->uuid('reseller_id')->nullable();
            $table->json('branding')->nullable();
            $table->timestamps();
        });

        Schema::create('lic_devices', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('licence_id')->constrained('lic_licences');
            $table->uuid('branch_id');
            $table->string('kind', 10); // till | phone
            $table->string('name');
            $table->text('public_key'); // base64 Ed25519, private half never leaves the device
            $table->char('key_fingerprint', 64)->unique();
            $table->string('status', 10); // active | blocked | removed
            $table->string('app_version', 30)->nullable();
            $table->timestamp('activated_at');
            $table->timestamp('last_seen_at')->nullable();
            $table->timestamps();
            $table->index(['licence_id', 'kind', 'status']);
        });

        Schema::create('lic_activation_requests', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->char('code_hash', 64)->unique(); // sha256 of the short code shown on the till
            $table->text('public_key');
            $table->char('key_fingerprint', 64);
            $table->string('kind', 10);
            $table->json('device_info')->nullable();
            $table->string('status', 10); // pending | approved | rejected | expired
            $table->foreignUuid('device_id')->nullable()->constrained('lic_devices');
            $table->unsignedBigInteger('approved_by')->nullable();
            $table->timestamp('expires_at');
            $table->timestamps();
        });

        // Single-use nonces for device-signed requests (replay protection).
        Schema::create('lic_used_nonces', function (Blueprint $table) {
            $table->char('nonce_hash', 64)->primary();
            $table->foreignUuid('device_id')->constrained('lic_devices');
            $table->timestamp('expires_at')->index();
        });

        // Permanent log of every licence action.
        Schema::create('lic_events', function (Blueprint $table) {
            $table->id();
            $table->uuid('licence_id')->nullable()->index();
            $table->uuid('device_id')->nullable();
            $table->string('action', 50);
            $table->unsignedBigInteger('actor_user_id')->nullable();
            $table->json('details')->nullable();
            $table->string('ip', 45)->nullable();
            $table->timestamp('created_at');
        });
    }

    public function down(): void
    {
        foreach (['lic_events', 'lic_used_nonces', 'lic_activation_requests', 'lic_devices', 'lic_licences'] as $t) {
            Schema::dropIfExists($t);
        }
    }
};
