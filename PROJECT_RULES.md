# ShopX rules

These are the rules from the product plan that the code must never break, the
place in the code that enforces each one, and the accounting rules.

## Rules the build must never break

| # | Rule | Where it is enforced | Proven by |
|---|------|----------------------|-----------|
| 1 | One business never sees another's data | `web/app/Tenancy/*`: global scope, fails closed without a current business; `business_id` is never mass-assignable | `tests/Feature/Tenancy/TenantIsolationTest.php` (also checks every model on a `business_id` table is scoped) |
| 2 | The server recalculates every price, discount and total | Phase 2 (sales sync). Use `App\Support\Money` only | — |
| 3 | Stock changes through one route only, with a permanent record | `App\Domain\Stock\StockLedger`; `stock_movements` append-only (model plus DB trigger) | `tests/Feature/Stock/StockLedgerTest.php`, `php artisan stock:verify` |
| 4 | Exact money, rounded in one shared place | Integer minor units; `Money::divRound` (PHP) / `divRound` (`packages/shared/src/money.ts`) | Shared `packages/shared/fixtures/money-vectors.json` |
| 5 | A finished sale is never edited or deleted | Phase 2. Journal entries are already append-only; corrections are reversals | `JournalPosterTest` |
| 6 | Retries never create duplicates | `idempotency_key` unique per business on stock movements and journal entries; till outbox ids | Ledger and journal tests |
| 7 | One-time codes work once, expire, and are logged | Activation codes: hashed, 30 min, single use; device-request nonces single use; `lic_events` log | `DeviceActivationTest` |
| 8 | Secrets never stored readable | Codes stored as sha256; device secret key in OS keyring; till DB encrypted (SQLCipher) | `store.rs` tests |
| 9 | A licence problem never interrupts an open bill or destroys data | `licence.rs::apply_at_boundary`: Limited waits for register close, capped at 24 h | `licence.rs`, `core.rs` tests |
| 10 | Daily backups, quarterly restore drill | Operations, before launch | — |

## Units

- Money: integer minor units (cents), column suffix `_minor`.
- Quantity: integer thousandths of the base unit, suffix `_milli` (1 kg = 1000, 1 piece = 1000).
- Rates: basis points, suffix `_bp` (18% VAT = 1800).
- Rounding: half away from zero, only in `divRound`.

## Accounting

Double entry. Every entry has at least 2 lines, each line has exactly one
positive side, and debits equal credits exactly. Accounts must exist and be
active. An entry cannot be dated in the future or fall in a closed fiscal
period. Entries are never edited: post a reversal (an entry can be reversed
once). Numbering runs per business.

Default chart (`App\Domain\Accounting\ChartOfAccounts`): 1xxx assets,
2xxx liabilities, 3xxx equity, 4xxx income, 5xxx cost of sales,
6xxx expenses.

| Code | Account | Code | Account |
|------|---------|------|---------|
| 1000 | Cash | 3000 | Owner's Equity |
| 1100 | Accounts Receivable | 3100 | Retained Earnings |
| 1200 | Inventory | 4000 | Sales Revenue |
| 1300 | POS Float | 4100 | Discounts Given (contra-revenue) |
| 1400 | Card and QR Clearing | 5000 | Cost of Goods Sold |
| 2000 | Accounts Payable | 5100 | Shrinkage and Wastage |
| 2100 | Tax Payable | 6000–6300 | Rent, Utilities, Payroll, Payment Fees |
| 2200 | Gift Cards and Store Credit | 6400 | Cash Over and Short |

Cash sale (tax-inclusive price):

```
DR 1000 Cash                  amount received
DR 4100 Discounts Given       discount
   CR 4000 Sales Revenue      net of tax, before discount
   CR 2100 Tax Payable        tax
DR 5000 Cost of Goods Sold    average cost x qty
   CR 1200 Inventory          average cost x qty
```

Other rules:
- Tax collected is a liability (2100), never revenue.
- Discounts are contra-revenue: a debit to 4100, never an expense.
- Gift cards, store credit and loyalty points are deferred revenue (2200) until redeemed.
- Returns post a new entry and never edit the original.
- Inventory is valued at weighted average cost, which `StockLedger` updates on every inbound movement. Batches will be sold first-expired-first-out from phase 6.
