<?php

namespace App\Domain\Catalog;

use App\Models\Product;
use App\Models\ProductBarcode;
use App\Models\ProductUnit;
use App\Models\ProductVariant;
use App\Models\TaxRate;
use App\Models\Unit;

/**
 * What a till downloads: every variant changed after the till's version, in
 * catalog_version order, a page at a time. A variant arrives whole (its
 * barcodes and packs included), so the till replaces it rather than merging.
 * Variants are never deleted, only deactivated, so no tombstones are needed.
 */
final class CatalogFeed
{
    public const MAX_PAGE = 2000;

    /**
     * @return array{version: int, has_more: bool, variants: list<array<string, mixed>>, tax_rates: list<array<string, mixed>>}
     */
    public function page(int $since, int $limit = 1000): array
    {
        $limit = max(1, min($limit, self::MAX_PAGE));
        $variants = ProductVariant::query()
            ->where('catalog_version', '>', $since)
            ->orderBy('catalog_version')
            ->limit($limit + 1)
            ->get();
        $hasMore = $variants->count() > $limit;
        $variants = $variants->take($limit);

        $products = Product::query()->whereIn('id', $variants->pluck('product_id')->unique())->get()->keyBy('id');
        $units = Unit::query()->get()->keyBy('id');
        $packs = ProductUnit::query()->whereIn('variant_id', $variants->pluck('id'))->get()->keyBy('id');
        $barcodes = ProductBarcode::query()->whereIn('variant_id', $variants->pluck('id'))->get()->groupBy('variant_id');

        $out = [];
        foreach ($variants as $v) {
            /** @var Product $p */
            $p = $products[$v->product_id];
            $unit = $units[$p->getAttribute('base_unit_id')] ?? null;
            $variantName = $v->getAttribute('name');
            $out[] = [
                'id' => $v->id,
                'product_id' => $p->id,
                'name' => $variantName ? "{$p->getAttribute('name')} {$variantName}" : $p->getAttribute('name'),
                'sku' => $v->getAttribute('sku'),
                'price_minor' => (int) $v->getAttribute('price_minor'),
                'tax_code' => $p->getAttribute('tax_code'),
                'unit_symbol' => $unit?->getAttribute('symbol') ?? 'pcs',
                'allows_fraction' => (bool) $unit?->getAttribute('allows_fraction'),
                'is_active' => (bool) $v->getAttribute('is_active') && (bool) $p->getAttribute('is_active'),
                'version' => (int) $v->getAttribute('catalog_version'),
                'barcodes' => ($barcodes[$v->id] ?? collect())->map(function (ProductBarcode $b) use ($packs, $units) {
                    $pack = $b->getAttribute('product_unit_id') ? ($packs[$b->getAttribute('product_unit_id')] ?? null) : null;

                    return [
                        'barcode' => $b->getAttribute('barcode'),
                        'product_unit_id' => $pack?->id,
                        'factor_milli' => $pack ? (int) $pack->getAttribute('factor_milli') : 1000,
                        'price_minor' => $pack?->getAttribute('price_minor') === null ? null : (int) $pack->getAttribute('price_minor'),
                        'unit_symbol' => $pack ? ($units[$pack->getAttribute('unit_id')] ?? null)?->getAttribute('symbol') : null,
                    ];
                })->values()->all(),
            ];
        }

        return [
            'version' => $out === [] ? $since : (int) end($out)['version'],
            'has_more' => $hasMore,
            'variants' => $out,
            'tax_rates' => array_values(TaxRate::query()->orderBy('code')->orderBy('starts_on')->get()->map(fn (TaxRate $t) => [
                'code' => $t->getAttribute('code'),
                'rate_bp' => (int) $t->getAttribute('rate_bp'),
                'starts_on' => $t->getAttribute('starts_on')?->format('Y-m-d'),
                'ends_on' => $t->getAttribute('ends_on')?->format('Y-m-d'),
            ])->all()),
        ];
    }
}
