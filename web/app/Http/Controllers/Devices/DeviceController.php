<?php

namespace App\Http\Controllers\Devices;

use App\Authorization\Permission;
use App\Http\Controllers\Controller;
use App\Licensing\DeviceActivation;
use App\Licensing\Models\Device;
use App\Licensing\Models\LicenceEvent;
use App\Licensing\Models\LicenceLookup;
use App\Models\Branch;
use App\Tenancy\CurrentBusiness;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Inertia\Inertia;
use Inertia\Response;

/** Owner's device screen: approve, name, block tills and phones. */
final class DeviceController extends Controller
{
    public function __construct(private readonly CurrentBusiness $current) {}

    public function index(): Response
    {
        Gate::authorize(Permission::DevicesManage->value);
        $licence = LicenceLookup::forBusiness($this->current->idOrFail());

        return Inertia::render('devices/index', [
            'licence' => [
                'number' => $licence->licence_number,
                'plan' => $licence->plan,
                'state' => $licence->state()->value,
                'is_trial' => $licence->is_trial,
                'ends_at' => $licence->ends_at->toIso8601String(),
                'limits' => $licence->limits,
            ],
            'branches' => Branch::query()->orderBy('name')->get(['id', 'name']),
            'devices' => $licence->devices()->orderBy('name')->get()->map(fn (Device $d) => [
                'id' => $d->id,
                'name' => $d->name,
                'kind' => $d->kind,
                'branch_id' => $d->branch_id,
                'status' => $d->status,
                'app_version' => $d->getAttribute('app_version'),
                'last_seen_at' => $d->last_seen_at?->toIso8601String(),
            ]),
        ]);
    }

    public function activate(Request $request, DeviceActivation $activation): RedirectResponse
    {
        Gate::authorize(Permission::DevicesManage->value);
        $data = $request->validate([
            'code' => ['required_without:request_code', 'nullable', 'string', 'max:20'],
            'request_code' => ['required_without:code', 'nullable', 'string', 'max:4000'],
            'branch_id' => ['required', 'uuid'],
            'name' => ['required', 'string', 'max:60'],
        ]);
        $branch = Branch::query()->findOrFail($request->string('branch_id')->toString()); // scoped: own branches only
        $licence = LicenceLookup::forBusiness($this->current->idOrFail());
        $userId = (int) $request->user()?->getAuthIdentifier();

        if (! empty($data['code'])) {
            $activation->approve($data['code'], $licence, $branch->id, $data['name'], $userId);

            return back()->with('success', "{$data['name']} is activated.");
        }

        ['pass' => $pass] = $activation->approveOffline($data['request_code'], $licence, $branch->id, $data['name'], $userId);

        return back()->with('response_code', $pass);
    }

    public function block(Request $request, Device $device): RedirectResponse
    {
        Gate::authorize(Permission::DevicesManage->value);
        $licence = LicenceLookup::forBusiness($this->current->idOrFail());
        abort_unless($device->licence_id === $licence->id, 404);

        $device->forceFill(['status' => 'blocked'])->save();
        LicenceEvent::log('device.blocked', $licence->id, $device->id, (int) $request->user()?->getAuthIdentifier());

        return back()->with('success', "{$device->name} is blocked. It stops at its next contact.");
    }

    public function unblock(Request $request, Device $device, DeviceActivation $activation): RedirectResponse
    {
        Gate::authorize(Permission::DevicesManage->value);
        $licence = LicenceLookup::forBusiness($this->current->idOrFail());
        abort_unless($device->licence_id === $licence->id, 404);

        $activation->unblock($device, (int) $request->user()?->getAuthIdentifier());

        return back()->with('success', "{$device->name} can sell again.");
    }
}
