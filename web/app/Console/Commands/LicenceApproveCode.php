<?php

namespace App\Console\Commands;

use App\Licensing\DeviceActivation;
use App\Licensing\Models\LicenceEvent;
use App\Licensing\Models\LicenceLookup;
use App\Models\Branch;
use App\Models\Business;
use App\Tenancy\CurrentBusiness;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;

#[Signature('licence:approve {code : Code shown on the till} {business : Business slug} {--branch=MAIN : Branch code} {--name=Till : Device name}')]
#[Description('Support tool: approve a till activation code for a business (logged)')]
final class LicenceApproveCode extends Command
{
    public function handle(DeviceActivation $activation, CurrentBusiness $current): int
    {
        $business = Business::query()->where('slug', $this->argument('business'))->firstOrFail();
        $branch = $current->run($business->id, fn () => Branch::query()->where('code', $this->option('branch'))->firstOrFail());
        $licence = LicenceLookup::forBusiness($business->id);

        ['device' => $device] = $activation->approve((string) $this->argument('code'), $licence, $branch->id, (string) $this->option('name'), null);
        LicenceEvent::log('support.approved_code', $licence->id, $device->id, details: ['via' => 'artisan']);
        $this->info("Approved {$device->name} ({$device->id}) on {$licence->licence_number}.");

        return self::SUCCESS;
    }
}
