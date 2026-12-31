<?php

namespace App\Http\Controllers;

use App\Authorization\Permission;
use App\Licensing\Models\Device;
use App\Licensing\Models\LicenceLookup;
use App\Models\Business;
use App\Models\ProductVariant;
use App\Models\Sale;
use App\Models\StockLevel;
use App\Tenancy\CurrentBusiness;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Gate;
use Inertia\Inertia;
use Inertia\Response;
use Throwable;

/** Today at a glance, in the business's own timezone. */
final class DashboardController extends Controller
{
    public function __construct(private readonly CurrentBusiness $current) {}

    public function __invoke(): Response
    {
        if ($this->current->id() === null) {
            // Vendor staff have no shop of their own.
            return Inertia::render('dashboard', [
                'business' => ['name' => (string) config('app.name'), 'currency' => 'LKR'], 'can_see_sales' => false,
                'today' => ['count' => 0, 'total_minor' => 0, 'tax_minor' => 0], 'days' => [], 'recent' => [], 'flagged' => 0,
                'tills' => null, 'products' => 0, 'negative_stock' => 0,
            ]);
        }
        $business = Business::query()->findOrFail($this->current->idOrFail());
        $canSeeSales = Gate::allows(Permission::ReportsView->value);
        $tz = $business->timezone ?: (string) config('app.timezone');
        $today = CarbonImmutable::now($tz)->startOfDay();

        $days = [];
        $recent = [];
        $todayTotals = ['count' => 0, 'total_minor' => 0, 'tax_minor' => 0];
        $flagged = 0;
        if ($canSeeSales) {
            $since = $today->subDays(6);
            $rows = Sale::query()->where('sold_at', '>=', $since->utc())->get(['sold_at', 'total_minor', 'tax_minor']);
            for ($i = 6; $i >= 0; $i--) {
                $days[$today->subDays($i)->format('Y-m-d')] = 0;
            }
            foreach ($rows as $s) {
                $day = $s->sold_at->setTimezone($tz)->format('Y-m-d');
                if (isset($days[$day])) {
                    $days[$day] += $s->total_minor;
                }
                if ($day === $today->format('Y-m-d')) {
                    $todayTotals['count']++;
                    $todayTotals['total_minor'] += $s->total_minor;
                    $todayTotals['tax_minor'] += $s->tax_minor;
                }
            }
            $flagged = Sale::query()->where('sold_at', '>=', $since->utc())->where('flagged', true)->count();
            $recent = Sale::query()->orderByDesc('sold_at')->limit(8)->get()->map(fn (Sale $s) => [
                'id' => $s->id, 'number' => $s->number, 'sold_at' => $s->sold_at->toIso8601String(), 'total_minor' => $s->total_minor, 'flags' => $s->flags,
            ]);
        }

        try {
            $licence = LicenceLookup::forBusiness($business->id);
            $tills = $licence->devices()->where('kind', 'till')->where('status', 'active')->get(['last_seen_at']);
            $tillInfo = [
                'active' => $tills->count(),
                'online' => $tills->filter(fn (Device $d): bool => $d->last_seen_at !== null && $d->last_seen_at->greaterThan(now()->subMinutes(15)))->count(),
                'licence_state' => $licence->state()->value,
                'licence_ends_at' => $licence->ends_at->toIso8601String(),
            ];
        } catch (Throwable) {
            $tillInfo = null;
        }

        return Inertia::render('dashboard', [
            'business' => ['name' => $business->name, 'currency' => $business->currency],
            'can_see_sales' => $canSeeSales,
            'today' => $todayTotals,
            'days' => collect($days)->map(fn ($total, $day) => ['day' => $day, 'total_minor' => $total])->values(),
            'recent' => $recent,
            'flagged' => $flagged,
            'tills' => $tillInfo,
            'products' => ProductVariant::query()->where('is_active', true)->count(),
            'negative_stock' => StockLevel::query()->where('on_hand_milli', '<', 0)->count(),
        ]);
    }
}
