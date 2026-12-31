<?php

namespace App\Http\Controllers\Till;

use App\Domain\Catalog\CatalogFeed;
use App\Domain\Sales\SaleRecorder;
use App\Http\Controllers\Controller;
use App\Licensing\DeviceActivation;
use App\Licensing\Models\Device;
use App\Models\Branch;
use App\Models\Business;
use App\Tenancy\CurrentBusiness;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;

/**
 * Till sync, on requests signed with the till's own key
 * (VerifyDeviceSignature). Everything runs inside the business that owns the
 * till's licence, so a till can only ever read and write its own business.
 */
final class SyncController extends Controller
{
    public const MAX_SALES_PER_BATCH = 100;

    public function __construct(private readonly CurrentBusiness $current) {}

    /** Catalog changes after the till's version, plus the shop details a receipt needs. */
    public function catalog(Request $request, CatalogFeed $feed, DeviceActivation $activation): JsonResponse
    {
        $data = $request->validate([
            'since' => ['required', 'integer', 'min:0'],
            'limit' => ['nullable', 'integer', 'min:1', 'max:'.CatalogFeed::MAX_PAGE],
        ]);
        $device = $this->device($request);
        if ($device->status !== 'active') {
            return response()->json(['message' => 'This device is blocked.', 'reason' => 'device_blocked'], 403);
        }
        $number = $activation->ensureNumber($device);

        return $this->current->run($device->licence->business_id, function () use ($device, $feed, $data, $number) {
            $business = Business::query()->findOrFail($device->licence->business_id);
            $branch = Branch::query()->findOrFail($device->branch_id);
            $device->forceFill(['last_seen_at' => Carbon::now()])->save();

            return response()->json([
                'business' => [
                    'name' => $business->name,
                    'vat_number' => $business->vat_number,
                    'currency' => $business->currency,
                    'timezone' => $business->timezone,
                ],
                'branch' => [
                    'id' => $branch->id,
                    'code' => $branch->getAttribute('code'),
                    'name' => $branch->getAttribute('name'),
                    'address' => $branch->getAttribute('address'),
                ],
                'device' => ['id' => $device->id, 'name' => $device->name, 'number' => $number],
                ...$feed->page((int) $data['since'], (int) ($data['limit'] ?? 1000)),
                'server_time' => now()->toIso8601ZuluString(),
            ]);
        });
    }

    /**
     * A batch of finished sales from the till's outbox. Each one succeeds or
     * fails alone; the till marks a sale sent on "accepted" or "duplicate".
     * A blocked till's sales are still taken: they were completed before it
     * heard about the block, and a finished sale is never thrown away.
     */
    public function sales(Request $request, SaleRecorder $recorder): JsonResponse
    {
        $data = $request->validate([
            'sales' => ['required', 'array', 'min:1', 'max:'.self::MAX_SALES_PER_BATCH],
            'sales.*' => ['array'],
        ]);
        $device = $this->device($request);
        if ($device->status === 'removed') {
            return response()->json(['message' => 'This device was removed from the licence.', 'reason' => 'device_removed'], 403);
        }

        $results = $this->current->run($device->licence->business_id, function () use ($device, $recorder, $data) {
            $out = [];
            foreach ($data['sales'] as $sale) {
                $out[] = $recorder->record($device->branch_id, $device->id, $sale);
            }
            $device->forceFill(['last_seen_at' => Carbon::now()])->save();

            return $out;
        });

        return response()->json(['results' => $results]);
    }

    private function device(Request $request): Device
    {
        /** @var Device $device */
        $device = $request->attributes->get('device');

        return $device;
    }
}
