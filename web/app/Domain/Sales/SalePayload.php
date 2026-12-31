<?php

namespace App\Domain\Sales;

use Carbon\CarbonImmutable;
use Illuminate\Support\Str;
use Throwable;

/**
 * A sale as the till sends it, checked for shape and normalised. Only the
 * fields the server uses are kept, in a fixed order, so the same sale always
 * hashes the same.
 */
final readonly class SalePayload
{
    /**
     * @param  list<array{line_no: int, variant_id: string, product_unit_id: string|null, qty_milli: int, unit_price_minor: int, discount_minor: int}>  $lines
     * @param  list<array{method: string, amount_minor: int, reference: string|null}>  $payments
     */
    private function __construct(
        public string $id,
        public string $number,
        public CarbonImmutable $soldAt,
        public array $lines,
        public array $payments,
        public int $tillTotalMinor,
    ) {}

    /** @param array<string, mixed> $p */
    public static function parse(array $p): self
    {
        $id = $p['id'] ?? null;
        if (! is_string($id) || ! Str::isUuid($id)) {
            throw new InvalidSale('Sale id must be a UUID.');
        }
        $number = $p['number'] ?? null;
        if (! is_string($number) || $number === '' || strlen($number) > 40) {
            throw new InvalidSale('Sale number is missing or too long.');
        }
        try {
            $soldAt = CarbonImmutable::parse(is_string($p['sold_at'] ?? null) ? $p['sold_at'] : throw new InvalidSale('sold_at is missing.'))->utc();
        } catch (InvalidSale $e) {
            throw $e;
        } catch (Throwable) {
            throw new InvalidSale('sold_at is not a date.');
        }

        $rawLines = $p['lines'] ?? null;
        if (! is_array($rawLines) || $rawLines === [] || count($rawLines) > 500) {
            throw new InvalidSale('A sale needs between 1 and 500 lines.');
        }
        $lines = [];
        $seen = [];
        foreach (array_values($rawLines) as $i => $l) {
            if (! is_array($l)) {
                throw new InvalidSale("Line {$i} is not readable.");
            }
            $lineNo = self::int($l, 'line_no', "line {$i}");
            if ($lineNo < 1 || isset($seen[$lineNo])) {
                throw new InvalidSale("Line numbers must be positive and unique (line {$i}).");
            }
            $seen[$lineNo] = true;
            $variant = $l['variant_id'] ?? null;
            $pack = $l['product_unit_id'] ?? null;
            if (! is_string($variant) || ! Str::isUuid($variant) || ($pack !== null && (! is_string($pack) || ! Str::isUuid($pack)))) {
                throw new InvalidSale("Line {$lineNo}: product id is not valid.");
            }
            $qty = self::int($l, 'qty_milli', "line {$lineNo}");
            $price = self::int($l, 'unit_price_minor', "line {$lineNo}");
            $disc = isset($l['discount_minor']) ? self::int($l, 'discount_minor', "line {$lineNo}") : 0;
            // Returns arrive in phase 3 as their own documents; a sale only sells.
            if ($qty <= 0 || $qty > 1_000_000_000 || $price < 0 || $price > 100_000_000_000 || $disc < 0) {
                throw new InvalidSale("Line {$lineNo}: quantity, price or discount is out of range.");
            }
            $lines[] = ['line_no' => $lineNo, 'variant_id' => strtolower($variant), 'product_unit_id' => $pack === null ? null : strtolower($pack), 'qty_milli' => $qty, 'unit_price_minor' => $price, 'discount_minor' => $disc];
        }
        usort($lines, fn ($a, $b) => $a['line_no'] <=> $b['line_no']);

        $rawPayments = $p['payments'] ?? [];
        if (! is_array($rawPayments) || count($rawPayments) > 20) {
            throw new InvalidSale('Payments are not readable.');
        }
        $payments = [];
        foreach (array_values($rawPayments) as $i => $pay) {
            if (! is_array($pay) || ! in_array($pay['method'] ?? null, SaleRecorder::METHODS, true)) {
                throw new InvalidSale('Payment method must be cash, card or qr.');
            }
            $amount = self::int($pay, 'amount_minor', "payment {$i}");
            if ($amount <= 0) {
                throw new InvalidSale('Payment amounts must be more than zero.');
            }
            $ref = $pay['reference'] ?? null;
            $payments[] = ['method' => $pay['method'], 'amount_minor' => $amount, 'reference' => is_string($ref) && $ref !== '' ? substr($ref, 0, 100) : null];
        }

        return new self(strtolower($id), $number, $soldAt, $lines, $payments, self::int($p, 'total_minor', 'sale'));
    }

    public function hash(): string
    {
        return hash('sha256', json_encode([
            $this->id, $this->number, $this->soldAt->format('Y-m-d\TH:i:s\Z'), $this->lines, $this->payments, $this->tillTotalMinor,
        ], JSON_THROW_ON_ERROR));
    }

    /** @param array<mixed> $a */
    private static function int(array $a, string $key, string $where): int
    {
        $v = $a[$key] ?? null;
        if (! is_int($v)) {
            throw new InvalidSale("{$where}: {$key} must be a whole number.");
        }

        return $v;
    }
}
