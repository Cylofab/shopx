<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Double-entry accounting. Entries and lines are append-only; corrections
 * are reversing entries (reverses_entry_id).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('accounts', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('business_id')->constrained()->cascadeOnDelete();
            $table->string('code', 10);
            $table->string('name');
            $table->string('type', 10); // asset | liability | equity | income | expense
            $table->boolean('is_system')->default(false);
            $table->boolean('is_active')->default(true);
            $table->timestamps();
            $table->unique(['business_id', 'code']);
        });

        Schema::create('fiscal_periods', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('business_id')->constrained()->cascadeOnDelete();
            $table->date('starts_on');
            $table->date('ends_on');
            $table->timestamp('closed_at')->nullable();
            $table->foreignId('closed_by')->nullable()->constrained('users');
            $table->timestamps();
        });

        Schema::create('journal_entries', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('business_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('branch_id')->nullable()->constrained();
            $table->unsignedBigInteger('number');
            $table->date('entry_date');
            $table->string('memo')->nullable();
            $table->string('source_type', 50)->nullable(); // sale, return, cash_collection, manual ...
            $table->uuid('source_id')->nullable();
            $table->uuid('reverses_entry_id')->nullable()->unique();
            $table->string('idempotency_key', 100);
            $table->foreignId('posted_by')->nullable()->constrained('users');
            $table->timestamp('created_at');
            $table->unique(['business_id', 'number']);
            $table->unique(['business_id', 'idempotency_key']);
        });

        Schema::create('journal_lines', function (Blueprint $table) {
            $table->id();
            $table->foreignUuid('business_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('journal_entry_id')->constrained();
            $table->foreignUuid('account_id')->constrained();
            $table->bigInteger('debit_minor')->default(0);
            $table->bigInteger('credit_minor')->default(0);
            $table->string('memo')->nullable();
            $table->index(['business_id', 'account_id']);
        });

        $tables = ['journal_entries', 'journal_lines'];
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
        Schema::dropIfExists('journal_lines');
        Schema::dropIfExists('journal_entries');
        Schema::dropIfExists('fiscal_periods');
        Schema::dropIfExists('accounts');
    }
};
