<?php

namespace App\Licensing;

use App\Licensing\Models\Licence;
use App\Licensing\Models\LicenceEvent;
use Carbon\CarbonInterface;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;

final class LicenceIssuer
{
    public function issueTrial(string $businessId, string $plan = 'business'): Licence
    {
        return $this->issue($businessId, $plan, Carbon::now()->addDays((int) config('licensing.trial_days')), isTrial: true);
    }

    /** @param list<string> $addons */
    public function issue(string $businessId, string $plan, CarbonInterface $endsAt, bool $isTrial = false, array $addons = [], ?int $actor = null): Licence
    {
        $limits = config("licensing.plans.{$plan}.limits") ?? throw new LicensingException("Unknown plan {$plan}", 'unknown_plan');

        $licence = Licence::query()->create([
            'licence_number' => 'SX-'.Str::upper(Str::random(4)).'-'.Str::upper(Str::random(4)).'-'.Str::upper(Str::random(4)),
            'business_id' => $businessId,
            'plan' => $plan,
            'addons' => $addons,
            'limits' => $limits,
            'is_trial' => $isTrial,
            'starts_at' => Carbon::now(),
            'ends_at' => $endsAt,
        ]);
        LicenceEvent::log('licence.issued', $licence->id, actor: $actor, details: ['plan' => $plan, 'trial' => $isTrial, 'ends_at' => $endsAt->toIso8601String()]);

        return $licence;
    }
}
