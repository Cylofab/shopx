# AGENTS.md

Single-package Next.js 14 (App Router) + TypeScript strict + Oracle 19c via TypeORM 1.x + Tailwind. Multi-tenant POS + ERP (shops -> products/customers/sales/staff + ledger/reports/BA/procurement). No monorepo, no tests, no CI, no `opencode.json`.

## Commands

```bash
npm install          # Node 20+
npm run dev          # http://localhost:3000
npm run build        # next build (oracledb externalized, see next.config.mjs)
npm run lint         # next lint (no ESLint/Prettier config files; uses Next defaults)
```

No test runner configured — verify with `build` + `lint`. No `test`/`typecheck` scripts.

## Env & Database

Env file is `.env.local` (gitignored, no `.env.example` committed). Required vars — `src/lib/datasource.ts:18`, `src/lib/auth.ts:6`, `src/lib/email.ts:3`:

```
ORACLE_USER / ORACLE_PASSWORD / ORACLE_CONNECT_STRING=host:port/service (e.g. localhost:1521/XEPDB1)
JWT_SECRET
NEXT_PUBLIC_APP_URL
SMTP_HOST / SMTP_PORT / SMTP_USER / SMTP_PASS
```

DB setup order (README + `scripts/`):
```bash
sqlplus sys@localhost:1521/XEPDB1 as sysdba @scripts/schema.sql          # creates SALES + sequence
sqlplus shopx/shopx123@localhost:1521/XEPDB1 @data/program_xls/oracle_import_xepdb1.sql  # legacy PLU/VIP/DEPARTMENT etc.
sqlplus shopx/shopx123@localhost:1521/XEPDB1 @scripts/migration.sql       # adds shops/users + shop_id columns, seeds shop_demo
sqlplus shopx/shopx123@localhost:1521/XEPDB1 @scripts/erp_migration.sql   # ERP: accounts/journal/suppliers/PO/stock_ledger + COA seed
node scripts/seed.mjs                                                     # upserts super_admin chathurapadmal3@gmail.com / chathura@1234
```
Requires Oracle Instant Client for `oracledb` native bindings. `oracledb` is externalized in `next.config.mjs:3-9` (`serverComponentsExternalPackages` + `webpack.externals`) — do not remove.

`getDataSource()` in `src/lib/datasource.ts:21` is a singleton, `synchronize: false`, `logging: false`. Never enable synchronize; all schema changes via `scripts/*.sql`.

## Architecture

- `src/app/page.tsx` — login/register (public). `(dashboard)/layout.tsx:1` is `"use client"` auth guard (redirects to `/` if no user) + `Sidebar.tsx` (role-based nav, fixed 256px). `super-admin/` is super_admin-only. ERP lives under `(dashboard)/erp/` (journal/reports/suppliers/PO) + `src/app/api/erp/`.
- `src/app/api/` — Next Route Handlers. All require `Authorization: Bearer <token>` except `auth/login`, `auth/verify-2fa`, `auth/verify-email`, `auth/reset-password`. `reset-password` POST uses JS expiry check (`src/app/api/auth/reset-password/route.ts:44`) — do not revert to DB string comparison (VARCHAR2 lexical + QueryBuilder alias bug caused 400).
- `src/contexts/AuthContext.tsx:35` — client session in `localStorage` keys `shopx_token` / `shopx_user`, 24h JWT (`src/lib/auth.ts:25`). 2FA flow: `login` returns `{require2fa, userId}` → `verify2FA` → stored session.
- `src/components/` — `Sidebar` (ERP group added), `Receipt`, `ProductForm`, `CustomerForm`, `KpiCard`; `src/components/documents/` — `Invoice`, `PurchaseBill`; `src/lib/pdf.ts` — `generatePdfFromElement` (80mm thermal vs A4) wraps `html2canvas+jsPDF`.
- `src/lib/entities/` — `Shop`, `User`, `Plu`, `Department`, `Vip`, `Sale` + ERP: `Account`, `JournalEntry`, `JournalLine`, `FiscalPeriod`, `Supplier`, `PurchaseOrder`, `PurchaseOrderLine`, `StockLedger`. Legacy tables (cashier, tax, etc.) have no entities. `src/lib/erp/posting.ts` validates balanced entries, builds sale posting per `PROJECT_RULES.md:148`; `src/lib/erp/reports.ts` aggregates TB/P&L/BS/Ledger; `src/lib/erp/accounts.ts` holds default COA.
- `src/app/(dashboard)/sales/page.tsx` — now toggles `Receipt` (80mm) vs `Invoice` (A4) via `generatePdfFromElement`; `src/app/(dashboard)/erp/` — journal entry form (live balance check), reports with CSV/Print, suppliers/PO CRUD, BA overview (`/api/erp/analytics`).

## Auth & Multi-tenancy (`src/lib/auth.ts:50`)

```ts
getAuthUser(req)  // parses Bearer token via verifyToken
requireRole(user, allowedRoles) // super_admin bypasses all checks
```

Every API route does `getAuthUser(req)` then role check then `if (user.role !== "super_admin") where.shopId = user.shopId` — replicate for new routes. Roles: `super_admin` (shops CRUD, sees all), `shop_admin` (own shop CRUD), `cashier` (POS POST + reads, blocked from `/api/sales GET`, `/api/stats`, categories).

## Oracle / TypeORM Gotchas

- Columns are `UPPER_SNAKE_CASE` mapped via `@Column({name:"..."})`. Table names: `SHOPS`/`USERS`/`SALES` (plural) vs `PLU`/`VIP`/`DEPARTMENT` (singular legacy) — `src/lib/entities/*.ts:3`. ERP tables: `ACCOUNTS`/`JOURNAL_ENTRIES`/`JOURNAL_LINES`/`SUPPLIERS`/`PURCHASE_ORDERS`/`STOCK_LEDGER`.
- Dates stored as `VARCHAR2(30)` ISO strings, not `DATE`; booleans as `NUMBER(1)` `1/0` (`isActive`, `emailVerified`, `twofaEnabled`, `posted`, `reversed`). Do not change types without SQL migration.
- PKs: `PLU.PLU_CODE:varchar2`, `VIP.VIP_CARD:varchar2`, `DEPARTMENT.INDEX:number`, `SHOPS/USERS/SALES/JOURNAL_*` etc `.ID:varchar2`. ERP PKs are also app-generated `Date.now()+random`.
- IDs are app-generated (`Date.now().toString(36)+random`, `src/app/api/sales/route.ts:59`) — no auto-increment except `seq_sale_id`.
- `SALE.ITEMS_JSON` is `CLOB` stringified `CartItem[]`; parse with try/catch (`src/app/api/sales/route.ts:24`).
- Sales POST (`src/app/api/sales/route.ts:51`) now uses `QueryRunner` tx: insert sale → stock decrement → `StockLedger` append → loyalty points → ledger posting via `buildSalePosting`+`createJournalEntry`; rollback on failure. Also decrements `PLU.STOCK` (`stock - :qty` where `stock >= :qty`) and increments `VIP.MEMBER_POINTS` via `NVL(member_points,0)+pts` — keep both UPDATE patterns.
- ERP `JournalLine` uses `In(codes)` not `findByIds` (TypeORM1 type mismatch `src/lib/erp/posting.ts:62`); avoid `for..of` on `Map`/`Set` without `Array.from` (TS `downlevelIteration` off `tsconfig.json`). `src/lib/pdf.ts` is `// @ts-nocheck` to dodge `jspdf` typings (`internal`/`addPage`).
- `ACCOUNT` codes are 4-digit `1xxx-6xxx`; `validatePostingLines` checks balanced `Σdebits==Σcredits`, `≥2` lines, valid codes, no future date, period not closed (`FISCAL_PERIODS`). Reversal swaps debit/credit (`posting.ts:reverse`).
- Reports (`src/lib/erp/reports.ts`) load all entries then filter in JS (VARCHAR2 date strings compare lexicographically ISO sort works); trial balance balanced if `|debits-credits|<0.01`.

## Conventions

- Path alias `@/*` → `src/*` (`tsconfig.json:18`). `strict: true`, `experimentalDecorators` + `emitDecoratorMetadata` required for TypeORM.
- No validation library (no Zod); manual checks in handlers. No `any` per `PROJECT_RULES.md`. Client components need `"use client"` top directive.
- Currency `formatCurrency`/`formatDate`/`generateReceiptNumber` in `src/lib/utils.ts`.
- Styling: Tailwind `emerald-600` primary, layout `flex h-screen bg-slate-50` + `ml-64` sidebar.

## Reference

`PROJECT_RULES.md` holds accounting double-entry / chart-of-accounts rules (now implemented via `src/lib/erp/*`) and additional structure notes — check before adding ledger/journal code.
