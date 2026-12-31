# AGENTS.md

ShopX: a multi-tenant POS + ERP sold to many shops, with an offline-first till and a licence server.
Rebuilt in December 2026 from the old Next.js/Oracle app (still in git history before branch `rebuild/laravel-tauri`).

| Part | Path | Stack |
|------|------|-------|
| Web: cloud API, admin, licence portal | `web/` | Laravel 13, Inertia 3 + React 19 + TypeScript, Fortify (2FA, passkeys), PostgreSQL |
| PC till | `till/` | Tauri 2 (Rust core in `src-tauri/`), React + TypeScript, SQLCipher-encrypted SQLite |
| Shared code | `packages/shared/` | TypeScript money rounding and licence types; cross-language test fixtures in `fixtures/` |
| Manager phone app | not started | Flutter (planned) |

Read `PROJECT_RULES.md` before you touch money, stock, journals, tenancy or licensing.

## Commands

```bash
# web/
composer install && npm install
php artisan migrate                # DB_CONNECTION=pgsql in production; tests use in-memory SQLite
php artisan licence:keygen         # dev Ed25519 key pair, add to web/.env
composer dev                       # serve + queue + vite
php artisan test                   # PHPUnit 12 (not Pest)
vendor/bin/pint                    # PHP format
vendor/bin/phpstan analyse --memory-limit=1G   # Larastan level 7, must pass
npm run types:check && npm run check           # tsc + vite-plus lint/format
php artisan wayfinder:generate --with-form     # after changing routes (TS route helpers)
php artisan stock:verify           # cached stock levels == ledger sums

# till/
npm install
SHOPX_VENDOR_PUBLIC_KEY=<LICENCE_SIGNING_PUBLIC_KEY> npm run tauri dev
cd src-tauri && cargo test && cargo clippy --all-targets && cargo fmt

# packages/shared/
npm test                           # node --test (type stripping, no deps)
```

Live till-to-server check (`till/src-tauri/src/lib.rs` `live_tests`): run the web app, then
`SHOPX_E2E_URL=… SHOPX_E2E_VENDOR_KEY=… SHOPX_E2E_CODE_FILE=… cargo test live_ -- --ignored`,
and approve the written code with `php artisan licence:approve <code> <business-slug>`.

## Web architecture (`web/app/`)

- `Tenancy/`: `CurrentBusiness` (scoped singleton) + `BelongsToBusiness` trait + `BusinessScope`. A query without a current business throws `MissingTenantContext`. `SetCurrentBusiness` middleware (web group) sets it from the user. Jobs and commands must use `CurrentBusiness::run($id, fn)`; cross-tenant code uses `->bypass()`. Every new business table needs `business_id` + the trait (a test enforces this). `business_id` is guarded: never mass-assign it.
- `Domain/Stock/StockLedger` is the only writer of stock (`stock_movements` append-only + `stock_levels` cache, row-locked, idempotency key + payload hash). Negative stock is allowed and flagged `went_negative`.
- `Domain/Accounting/JournalPoster` is the only writer of journals (validates, numbers, reverses). `ChartOfAccounts` holds the default codes.
- `Domain/Business/BusinessProvisioner` creates a business ready to sell. Registration (`Actions/Fortify/CreateNewUser`) calls it and issues a trial licence.
- `Authorization/`: `Permission` enum values are gate abilities (`Gate::before` in `AppServiceProvider`); roles have three parts: `web_permissions`, `phone_permissions`, `approvals` (`ApprovalAction`, `ApprovalMethod`). `'*'` = all.
- `Licensing/`: kept separate from business data (`lic_*` tables, no FKs into business tables) so it can move to its own service. `LicenceSigner` (Ed25519; swap `SodiumLicenceSigner` for KMS/HSM in production), `PassIssuer` (token `b64url(json).b64url(sig)` over `"shopx-pass:v1:"+body`), `DeviceActivation` (code / offline request code / renew, till limit), `LicenceStateRule`, `Http/VerifyDeviceSignature` (device-signed requests, single-use nonces).
- `Domain/Catalog/`: `ProductCatalog` (create and edit single-variant products, receive stock and post its journal), `CatalogVersion` (per-business counter, bumped under a row lock inside a transaction; every variant change stamps `product_variants.catalog_version`), `CatalogFeed` (the till's paged "changes after version N").
- `Domain/Sales/SaleRecorder` turns a till sale (`SalePayload`) into `sales` / `sale_lines` / `sale_payments` (append-only), stock movements and one journal entry. It works out every figure again and flags differences (`flags` json + `flagged` bool). The sale id is the till's UUIDv7: same id + same hash = `duplicate`, a different hash = `conflict`.
- Routes: `routes/web.php` (Inertia, session auth), `routes/api.php` (`/api/till/*`, no session). Device-signed till sync: `POST /api/till/catalog {since, limit}` (active devices only) and `POST /api/till/sales {sales: [≤100]}` (per-sale status `accepted|duplicate|conflict|rejected`; a blocked till may still deliver its sales). Devices get a number per licence, so receipt numbers read `MAIN-01-000123`.

## Till architecture (`till/src-tauri/src/`)

`identity.rs` (device Ed25519 key in the OS keyring via `secrets.rs`), `licence.rs` (pass verification, state rule, clock check, apply-at-register-close), `store.rs` (SQLCipher DB with kv + outbox; key in the keyring), `api.rs` (licence server client, rustls), `core.rs` (`TillCore` state, `sync` = push outbox then pull catalog pages), `money.rs` (rounding twin), `pos.rs` (catalog tables, lookup/search, `quote` prices the cart, `complete_sale` writes the sale and its outbox row in one transaction, receipts, sync status), `lib.rs` (Tauri commands). Prices are worked out in Rust only; the sale screen shows what `quote_cart` returns. Screens (`till/src/`) call commands only. The CSP blocks network access from the webview; all network traffic goes through Rust.

The vendor public key is compiled in from `SHOPX_VENDOR_PUBLIC_KEY`. Without it, the till reports Unactivated.

## Cross-language contracts (change both sides together)

- Money rounding: `web/app/Support/Money.php` ⇄ `packages/shared/src/money.ts` ⇄ `till/src-tauri/src/money.rs`, fixture `money-vectors.json`.
- Sale sync: `SalePayload.php` / `SaleRecorder.php` / `CatalogFeed.php` ⇄ `pos.rs` (`CatalogPage`, outbox payload) and `api.rs`. The till's line totals must match the server's or bills get flagged `total_differs`.
- Licence state: `LicenceStateRule.php` ⇄ `licence.rs::evaluate`, fixture `licence-state-vectors.json`.
- Pass and device-request signatures: `PassIssuer.php`, `VerifyDeviceSignature.php` ⇄ `licence.rs`, `identity.rs`, fixture `pass-vector.json` (regenerate: `UPDATE_FIXTURES=1 php artisan test --filter=cross_language`).

## Conventions

- Money `_minor` ints, quantity `_milli` ints, rates `_bp`. Never floats.
- UUIDv7 primary keys for business data (`HasUuids`), so tills can create ids offline.
- Ledgers are append-only (`App\Support\AppendOnly` + DB triggers on pgsql and sqlite).
- PHP: strict types via Larastan level 7, no suppressions. TS: strict.
- Environment on the dev machine: PHP lacks `pdo_pgsql`/`sodium` (sodium comes via `paragonie/sodium_compat`), and PostgreSQL isn't running, so local dev and tests use SQLite.
