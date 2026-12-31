<?php

namespace App\Domain\Catalog;

use App\Domain\Accounting\ChartOfAccounts;
use App\Domain\Accounting\JournalPoster;
use App\Domain\Accounting\PostingLine;
use App\Domain\Stock\MovementKind;
use App\Domain\Stock\StockChange;
use App\Domain\Stock\StockLedger;
use App\Models\Brand;
use App\Models\Category;
use App\Models\Product;
use App\Models\ProductBarcode;
use App\Models\ProductVariant;
use App\Support\Money;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Creates and edits sellable products from the web admin. Every change bumps
 * the variant's catalog_version so tills pick it up on their next sync.
 *
 * Phase 2 screens manage single products (one variant). Packs and variants
 * already work in sync and on the till; their screens come later.
 */
final class ProductCatalog
{
    public function __construct(
        private readonly CatalogVersion $versions,
        private readonly StockLedger $stock,
        private readonly JournalPoster $journals,
    ) {}

    /**
     * @param  array{name: string, sku: string, price_minor: int, unit_id: string, tax_code: string|null, category?: string|null, brand?: string|null, barcodes?: list<string>, is_active?: bool}  $data
     */
    public function save(array $data, ?Product $product = null): Product
    {
        return DB::transaction(function () use ($data, $product) {
            $barcodes = $this->cleanBarcodes($data['barcodes'] ?? []);
            $variant = $product?->variants()->orderBy('created_at')->first();
            $this->assertUnique($data['sku'], $barcodes, $variant?->id);

            $fields = [
                'name' => trim($data['name']),
                'base_unit_id' => $data['unit_id'],
                'tax_code' => $data['tax_code'],
                'category_id' => $this->categoryId($data['category'] ?? null),
                'brand_id' => $this->brandId($data['brand'] ?? null),
                'is_active' => $data['is_active'] ?? true,
            ];
            if ($product === null) {
                $product = Product::query()->create($fields + ['type' => 'single']);
            } else {
                $product->update($fields);
            }

            $variantFields = [
                'sku' => trim($data['sku']),
                'price_minor' => $data['price_minor'],
                'is_active' => $data['is_active'] ?? true,
                'catalog_version' => $this->versions->next(),
            ];
            if ($variant === null) {
                $variant = ProductVariant::query()->create($variantFields + ['product_id' => $product->id]);
            } else {
                $variant->update($variantFields);
            }

            // Replace the base-unit barcodes; pack barcodes (product_unit_id set) are left alone.
            ProductBarcode::query()->where('variant_id', $variant->id)->whereNull('product_unit_id')->delete();
            foreach ($barcodes as $code) {
                ProductBarcode::query()->create(['variant_id' => $variant->id, 'barcode' => $code]);
            }

            return $product;
        });
    }

    /**
     * Stock arriving: opening stock (paid for by the owner) or a delivery not
     * yet paid for. Moves stock through the ledger and books its value, so the
     * Inventory account always matches stock value.
     */
    public function receiveStock(ProductVariant $variant, string $locationId, int $qtyMilli, int $unitCostMinor, bool $opening, ?int $userId = null, ?string $reason = null): void
    {
        if ($qtyMilli <= 0 || $unitCostMinor < 0) {
            throw ValidationException::withMessages(['qty' => 'Quantity must be more than zero and cost cannot be negative.']);
        }
        DB::transaction(function () use ($variant, $locationId, $qtyMilli, $unitCostMinor, $opening, $userId, $reason) {
            $key = 'receive:'.Str::uuid7();
            $movement = $this->stock->record(new StockChange(
                $variant->id, $locationId, $qtyMilli, $opening ? MovementKind::Opening : MovementKind::Receipt, $key,
                unitCostMinor: $unitCostMinor, reason: $reason, userId: $userId,
            ));
            $value = Money::of($unitCostMinor)->timesQty($qtyMilli)->minor;
            if ($value > 0) {
                $this->journals->post(now(), [
                    PostingLine::debit(ChartOfAccounts::INVENTORY, $value),
                    PostingLine::credit($opening ? ChartOfAccounts::OWNER_EQUITY : ChartOfAccounts::PAYABLES, $value),
                ], $key, $opening ? 'Opening stock' : 'Stock received', 'stock_movement', $movement->id, userId: $userId);
            }
        });
    }

    /**
     * @param  list<string>  $barcodes
     * @return list<string>
     */
    private function cleanBarcodes(array $barcodes): array
    {
        $clean = array_values(array_unique(array_filter(array_map(fn ($b) => trim((string) $b), $barcodes), fn ($b) => $b !== '')));
        foreach ($clean as $code) {
            if (strlen($code) > 64 || ! preg_match('/^[\x21-\x7E]+$/', $code)) {
                throw ValidationException::withMessages(['barcodes' => "Barcode \"{$code}\" has spaces or characters a scanner cannot send."]);
            }
        }

        return $clean;
    }

    /** @param list<string> $barcodes */
    private function assertUnique(string $sku, array $barcodes, ?string $variantId): void
    {
        $skuTaken = ProductVariant::query()->where('sku', trim($sku))
            ->when($variantId, fn ($q) => $q->whereKeyNot($variantId))->exists();
        if ($skuTaken) {
            throw ValidationException::withMessages(['sku' => 'Another product already uses this code.']);
        }
        if ($barcodes === []) {
            return;
        }
        $taken = ProductBarcode::query()->whereIn('barcode', $barcodes)
            ->when($variantId, fn ($q) => $q->where(fn ($w) => $w->where('variant_id', '!=', $variantId)->orWhereNotNull('product_unit_id')))
            ->pluck('barcode')->all();
        if ($taken !== []) {
            throw ValidationException::withMessages(['barcodes' => 'Already used by another product: '.implode(', ', $taken)]);
        }
    }

    private function categoryId(?string $name): ?string
    {
        $name = trim((string) $name);

        return $name === '' ? null : Category::query()->firstOrCreate(['name' => $name])->id;
    }

    private function brandId(?string $name): ?string
    {
        $name = trim((string) $name);

        return $name === '' ? null : Brand::query()->firstOrCreate(['name' => $name])->id;
    }
}
