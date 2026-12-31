<?php

namespace App\Console\Commands;

use App\Domain\Stock\StockLedger;
use App\Models\Business;
use App\Tenancy\CurrentBusiness;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;

#[Signature('stock:verify')]
#[Description('Check that every cached stock level equals the sum of its ledger movements')]
final class StockVerify extends Command
{
    public function handle(CurrentBusiness $current, StockLedger $ledger): int
    {
        $bad = 0;
        foreach (Business::query()->get() as $business) {
            $mismatches = $current->run($business->id, fn () => $ledger->mismatches());
            foreach ($mismatches as $m) {
                $bad++;
                $this->error("{$business->name}: variant {$m['variant_id']} at {$m['location_id']} cached {$m['cached']} vs ledger {$m['ledger']}");
            }
        }
        $bad === 0 ? $this->info('All stock levels match the ledger.') : $this->error("{$bad} mismatches.");

        return $bad === 0 ? self::SUCCESS : self::FAILURE;
    }
}
