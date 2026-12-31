<?php

namespace App\Http\Controllers\Sales;

use App\Authorization\Permission;
use App\Http\Controllers\Controller;
use App\Licensing\Models\Device;
use App\Models\Branch;
use App\Models\JournalEntry;
use App\Models\Sale;
use App\Models\SaleLine;
use App\Models\SalePayment;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Inertia\Inertia;
use Inertia\Response;

/** Sales as the tills reported them, with the server's own totals. */
final class SaleController extends Controller
{
    public function index(Request $request): Response
    {
        Gate::authorize(Permission::ReportsView->value);
        $flagged = $request->boolean('flagged');
        $query = Sale::query()
            ->when($flagged, fn ($q) => $q->where('flagged', true))
            ->orderByDesc('sold_at');
        $sales = (clone $query)->paginate(30)->withQueryString();
        $devices = Device::query()->whereIn('id', collect($sales->items())->pluck('device_id')->unique())->pluck('name', 'id');

        return Inertia::render('sales/index', [
            'sales' => $sales->through(fn (Sale $s) => [
                'id' => $s->id,
                'number' => $s->number,
                'sold_at' => $s->sold_at->toIso8601String(),
                'till' => $devices[$s->device_id] ?? '—',
                'total_minor' => $s->total_minor,
                'tax_minor' => $s->tax_minor,
                'flags' => $s->flags,
            ]),
            'filters' => ['flagged' => $flagged],
        ]);
    }

    public function show(Sale $sale): Response
    {
        Gate::authorize(Permission::ReportsView->value);

        return Inertia::render('sales/show', [
            'sale' => [
                'id' => $sale->id,
                'number' => $sale->number,
                'sold_at' => $sale->sold_at->toIso8601String(),
                'received_at' => $sale->received_at->toIso8601String(),
                'branch' => Branch::query()->whereKey($sale->branch_id)->value('name'),
                'till' => Device::query()->whereKey($sale->device_id)->value('name'),
                'gross_minor' => $sale->gross_minor,
                'discount_minor' => $sale->discount_minor,
                'tax_minor' => $sale->tax_minor,
                'total_minor' => $sale->total_minor,
                'paid_minor' => $sale->paid_minor,
                'change_minor' => $sale->change_minor,
                'till_total_minor' => $sale->till_total_minor,
                'flags' => $sale->flags,
                'journal_number' => $sale->journal_entry_id ? JournalEntry::query()->whereKey($sale->journal_entry_id)->value('number') : null,
                'lines' => $sale->lines()->get()->map(fn (SaleLine $l) => [
                    'line_no' => $l->line_no,
                    'name' => $l->name,
                    'qty_milli' => $l->qty_milli,
                    'unit_price_minor' => $l->unit_price_minor,
                    'catalog_price_minor' => $l->catalog_price_minor,
                    'discount_minor' => $l->discount_minor,
                    'net_minor' => $l->net_minor,
                    'tax_code' => $l->tax_code,
                    'tax_minor' => $l->tax_minor,
                ]),
                'payments' => $sale->payments()->get()->map(fn (SalePayment $p) => ['method' => $p->method, 'amount_minor' => $p->amount_minor]),
            ],
        ]);
    }
}
