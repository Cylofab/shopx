<?php

namespace App\Domain\Business;

use App\Authorization\DefaultRoles;
use App\Domain\Accounting\ChartOfAccounts;
use App\Models\Account;
use App\Models\Branch;
use App\Models\Business;
use App\Models\Role;
use App\Models\StockLocation;
use App\Models\TaxRate;
use App\Models\Unit;
use App\Models\User;
use App\Tenancy\CurrentBusiness;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Creates a business ready to sell on day one: main branch with shop floor
 * and back store, default chart of accounts, units, tax rate, the three
 * default roles, and the owner user.
 */
final class BusinessProvisioner
{
    public function __construct(private readonly CurrentBusiness $current) {}

    /**
     * @param  array{name: string, email: string, password: string}  $owner
     */
    public function provision(string $businessName, array $owner, string $vatRateStartsOn = '2024-01-01'): Business
    {
        return DB::transaction(function () use ($businessName, $owner, $vatRateStartsOn) {
            $business = Business::query()->create([
                'name' => $businessName,
                'slug' => Str::slug($businessName).'-'.Str::lower(Str::random(6)),
            ]);

            $this->current->run($business->id, function () use ($business, $owner, $vatRateStartsOn) {
                $branch = Branch::query()->create(['code' => 'MAIN', 'name' => 'Main branch']);
                StockLocation::query()->create(['branch_id' => $branch->id, 'name' => 'Shop floor', 'kind' => 'floor']);
                StockLocation::query()->create(['branch_id' => $branch->id, 'name' => 'Back store', 'kind' => 'back_store']);

                foreach (ChartOfAccounts::defaults() as $acc) {
                    Account::query()->create($acc + ['is_system' => true]);
                }

                Unit::query()->create(['name' => 'Piece', 'symbol' => 'pcs', 'allows_fraction' => false]);
                Unit::query()->create(['name' => 'Kilogram', 'symbol' => 'kg', 'allows_fraction' => true]);
                Unit::query()->create(['name' => 'Litre', 'symbol' => 'l', 'allows_fraction' => true]);

                // Sri Lanka VAT 18%. Rates carry start dates so a change needs no update.
                TaxRate::query()->create(['code' => 'VAT', 'name' => 'VAT', 'rate_bp' => 1800, 'starts_on' => $vatRateStartsOn]);
                TaxRate::query()->create(['code' => 'EXEMPT', 'name' => 'Exempt', 'rate_bp' => 0, 'starts_on' => $vatRateStartsOn]);

                $roles = [];
                foreach (DefaultRoles::all() as $name => $def) {
                    $roles[$name] = Role::query()->create(['name' => $name] + $def);
                }

                $user = new User(['name' => $owner['name'], 'email' => $owner['email'], 'password' => $owner['password']]);
                $user->business_id = $business->id;
                $user->save();
                $user->assignRole($roles['Owner']);
            });

            return $business;
        });
    }
}
