<?php

namespace App\Http\Controllers\Catalog;

use App\Authorization\Permission;
use App\Domain\Catalog\ProductCatalog;
use App\Http\Controllers\Controller;
use App\Models\Brand;
use App\Models\Category;
use App\Models\Product;
use App\Models\ProductBarcode;
use App\Models\ProductVariant;
use App\Models\StockLevel;
use App\Models\StockLocation;
use App\Models\StockMovement;
use App\Models\TaxRate;
use App\Models\Unit;
use App\Support\Money;
use App\Support\Quantity;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;
use InvalidArgumentException;

/** Products the tills sell, and the stock behind them. */
final class ProductController extends Controller
{
    public function index(Request $request): Response
    {
        Gate::authorize(Permission::ProductsView->value);
        $q = trim($request->string('q')->toString());

        $variants = ProductVariant::query()
            ->join('products', 'products.id', '=', 'product_variants.product_id')
            ->when($q !== '', function ($w) use ($q) {
                $like = '%'.mb_strtolower($q).'%';
                $w->where(fn ($x) => $x
                    ->whereRaw('lower(products.name) like ?', [$like])
                    ->orWhereRaw('lower(product_variants.sku) like ?', [$like])
                    ->orWhereIn('product_variants.id', ProductBarcode::query()->where('barcode', $q)->select('variant_id')));
            })
            ->select('product_variants.id', 'product_variants.sku', 'product_variants.price_minor', 'product_variants.is_active', 'products.id as product_id', 'products.name', 'products.tax_code')
            ->addSelect(['on_hand_milli' => StockLevel::query()->selectRaw('coalesce(sum(on_hand_milli), 0)')->whereColumn('variant_id', 'product_variants.id')])
            ->orderBy('products.name')
            ->paginate(25)
            ->withQueryString()
            ->through(fn (ProductVariant $v) => [
                'id' => $v->id,
                'product_id' => $v->getAttribute('product_id'),
                'name' => $v->getAttribute('name'),
                'sku' => $v->getAttribute('sku'),
                'price_minor' => (int) $v->getAttribute('price_minor'),
                'tax_code' => $v->getAttribute('tax_code'),
                'on_hand_milli' => (int) $v->getAttribute('on_hand_milli'),
                'is_active' => (bool) $v->getAttribute('is_active'),
            ]);

        return Inertia::render('products/index', [
            'products' => $variants,
            'filters' => ['q' => $q],
            'can_manage' => Gate::allows(Permission::ProductsManage->value),
        ]);
    }

    public function create(): Response
    {
        Gate::authorize(Permission::ProductsManage->value);

        return Inertia::render('products/form', $this->formOptions() + ['product' => null, 'stock' => [], 'movements' => []]);
    }

    public function store(Request $request, ProductCatalog $catalog): RedirectResponse
    {
        Gate::authorize(Permission::ProductsManage->value);
        $data = $this->validated($request);
        $product = $catalog->save($data);

        // Optional opening stock, entered with the product.
        $openingQty = trim($request->string('opening_qty')->toString());
        if ($openingQty !== '' && $openingQty !== '0' && Gate::allows(Permission::StockAdjust->value)) {
            $variant = $product->variants()->firstOrFail();
            $location = StockLocation::query()->orderByRaw("CASE WHEN kind = 'floor' THEN 0 ELSE 1 END")->firstOrFail();
            $catalog->receiveStock($variant, $location->id, $this->qty($openingQty, 'opening_qty'), $this->money($request->string('opening_cost')->toString() ?: '0', 'opening_cost'), opening: true, userId: $this->userId($request));
        }

        return to_route('products.edit', $product->id)->with('success', "{$product->getAttribute('name')} is saved. Tills get it on their next sync.");
    }

    public function edit(Product $product): Response
    {
        Gate::authorize(Permission::ProductsView->value);
        $variant = $product->variants()->orderBy('created_at')->firstOrFail();
        $locations = StockLocation::query()->orderBy('name')->get()->keyBy('id');

        return Inertia::render('products/form', $this->formOptions() + [
            'product' => [
                'id' => $product->id,
                'variant_id' => $variant->id,
                'name' => $product->getAttribute('name'),
                'sku' => $variant->getAttribute('sku'),
                'price' => Money::of((int) $variant->getAttribute('price_minor'))->format(),
                'unit_id' => $product->getAttribute('base_unit_id'),
                'tax_code' => $product->getAttribute('tax_code'),
                'category' => $product->getAttribute('category_id') ? Category::query()->whereKey($product->getAttribute('category_id'))->value('name') : null,
                'brand' => $product->getAttribute('brand_id') ? Brand::query()->whereKey($product->getAttribute('brand_id'))->value('name') : null,
                'barcodes' => ProductBarcode::query()->where('variant_id', $variant->id)->whereNull('product_unit_id')->orderBy('created_at')->pluck('barcode')->all(),
                'is_active' => (bool) $product->getAttribute('is_active'),
                'avg_cost_minor' => Gate::allows(Permission::CostView->value) ? (int) $variant->getAttribute('avg_cost_minor') : null,
            ],
            'stock' => $locations->map(fn (StockLocation $l) => [
                'location_id' => $l->id,
                'location' => $l->getAttribute('name'),
                'on_hand_milli' => (int) StockLevel::query()->where('variant_id', $variant->id)->where('location_id', $l->id)->value('on_hand_milli'),
            ])->values(),
            'movements' => StockMovement::query()->where('variant_id', $variant->id)->latest('created_at')->limit(15)->get()->map(fn (StockMovement $m) => [
                'id' => $m->id,
                'kind' => $m->kind,
                'qty_milli' => $m->qty_milli,
                'location' => ($locations[$m->location_id] ?? null)?->getAttribute('name'),
                'went_negative' => $m->went_negative,
                'at' => $m->getAttribute('occurred_at')?->toIso8601String(),
            ]),
        ]);
    }

    public function update(Request $request, Product $product, ProductCatalog $catalog): RedirectResponse
    {
        Gate::authorize(Permission::ProductsManage->value);
        $catalog->save($this->validated($request), $product);

        return back()->with('success', 'Saved. Tills get the change on their next sync.');
    }

    public function receiveStock(Request $request, Product $product, ProductCatalog $catalog): RedirectResponse
    {
        Gate::authorize(Permission::StockAdjust->value);
        $data = $request->validate([
            'location_id' => ['required', 'uuid'],
            'qty' => ['required', 'string'],
            'unit_cost' => ['required', 'string'],
            'kind' => ['required', 'in:receipt,opening'],
            'reason' => ['nullable', 'string', 'max:200'],
        ]);
        $location = StockLocation::query()->whereKey($data['location_id'])->firstOrFail(); // scoped: own locations only
        $catalog->receiveStock(
            $product->variants()->orderBy('created_at')->firstOrFail(), $location->id,
            $this->qty($data['qty'], 'qty'), $this->money($data['unit_cost'], 'unit_cost'),
            opening: $data['kind'] === 'opening', userId: $this->userId($request), reason: $data['reason'] ?? null,
        );

        return back()->with('success', 'Stock added.');
    }

    /** @return array{name: string, sku: string, price_minor: int, unit_id: string, tax_code: string|null, category: string|null, brand: string|null, barcodes: list<string>, is_active: bool} */
    private function validated(Request $request): array
    {
        $taxCodes = TaxRate::query()->distinct()->pluck('code')->all();
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'sku' => ['required', 'string', 'max:60'],
            'price' => ['required', 'string'],
            'unit_id' => ['required', 'uuid'],
            'tax_code' => ['nullable', 'string', 'in:'.implode(',', $taxCodes)],
            'category' => ['nullable', 'string', 'max:80'],
            'brand' => ['nullable', 'string', 'max:80'],
            'barcodes' => ['nullable', 'string', 'max:2000'],
            'is_active' => ['nullable', 'boolean'],
        ]);
        $unit = Unit::query()->whereKey($data['unit_id'])->firstOrFail(); // scoped: own units only
        $price = $this->money($data['price'], 'price');
        if ($price < 0) {
            throw ValidationException::withMessages(['price' => 'Price cannot be negative.']);
        }

        return [
            'name' => $data['name'],
            'sku' => $data['sku'],
            'price_minor' => $price,
            'unit_id' => $unit->id,
            'tax_code' => $data['tax_code'] ?? null,
            'category' => $data['category'] ?? null,
            'brand' => $data['brand'] ?? null,
            'barcodes' => preg_split('/[\s,]+/', (string) ($data['barcodes'] ?? ''), -1, PREG_SPLIT_NO_EMPTY) ?: [],
            'is_active' => (bool) ($data['is_active'] ?? true),
        ];
    }

    /** @return array<string, mixed> */
    private function formOptions(): array
    {
        return [
            'units' => Unit::query()->orderBy('name')->get(['id', 'name', 'symbol']),
            'tax_codes' => TaxRate::query()->orderBy('code')->get()->unique('code')->map(fn (TaxRate $t) => ['code' => $t->getAttribute('code'), 'name' => $t->getAttribute('name'), 'rate_bp' => (int) $t->getAttribute('rate_bp')])->values(),
            'categories' => Category::query()->orderBy('name')->pluck('name'),
            'brands' => Brand::query()->orderBy('name')->pluck('name'),
            'locations' => StockLocation::query()->orderBy('name')->get(['id', 'name']),
            'can_manage' => Gate::allows(Permission::ProductsManage->value),
            'can_adjust_stock' => Gate::allows(Permission::StockAdjust->value),
        ];
    }

    private function money(string $value, string $field): int
    {
        try {
            return Money::parse(str_replace(',', '', $value))->minor;
        } catch (InvalidArgumentException) {
            throw ValidationException::withMessages([$field => 'Enter an amount like 450 or 450.50.']);
        }
    }

    private function qty(string $value, string $field): int
    {
        try {
            $milli = Quantity::parse($value);
        } catch (InvalidArgumentException) {
            throw ValidationException::withMessages([$field => 'Enter a quantity like 12 or 2.5.']);
        }
        if ($milli <= 0) {
            throw ValidationException::withMessages([$field => 'Quantity must be more than zero.']);
        }

        return $milli;
    }

    private function userId(Request $request): ?int
    {
        $id = $request->user()?->getAuthIdentifier();

        return is_int($id) ? $id : null;
    }
}
