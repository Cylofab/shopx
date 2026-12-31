# ShopX

A POS and ERP for shops, sold to many businesses. The till keeps selling
without internet. Stock and cash have one trusted record. A licence server
controls which shops, branches and tills may run.

- `web/`: Laravel 13 + React. Cloud API, owner admin, licence portal. PostgreSQL.
- `till/`: Tauri 2 + React. PC till with a Rust core and an encrypted local database.
- `packages/shared/`: TypeScript shared by both, plus test fixtures that the PHP, TypeScript and Rust code must all pass.

## Getting started

Requirements: PHP 8.3+ with `pdo_pgsql`, Composer, Node 20+, PostgreSQL 16+,
and Rust stable. The till also needs the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/).

```bash
cd web
cp .env.example .env
composer install && npm install
php artisan key:generate
php artisan licence:keygen        # paste both lines into .env
php artisan migrate
composer dev                      # http://localhost:8000
```

Register an account. This creates your business, its main branch, chart of
accounts, tax rates, roles and a 30-day trial licence.

```bash
cd till
npm install
SHOPX_VENDOR_PUBLIC_KEY=<LICENCE_SIGNING_PUBLIC_KEY from web/.env> npm run tauri dev
```

The till shows an activation code. In the web admin, open **Tills and
devices**, enter the code, and choose a branch and a name.

## Tests

```bash
cd web && php artisan test && vendor/bin/phpstan analyse --memory-limit=1G
cd till/src-tauri && cargo test
cd packages/shared && npm test
```

## Status

Phase 1 (foundation) is under way. See `PROJECT_RULES.md` for the rules
and `AGENTS.md` for the architecture.
