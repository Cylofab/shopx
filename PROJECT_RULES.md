# ShopX POS - Project Rules & Summary

## Project Overview

**ShopX POS** is a Point of Sale System built with Next.js 14 (App Router), TypeScript, and Oracle Database via TypeORM.

### Tech Stack
- **Framework**: Next.js 14 (App Router)
- **Language**: TypeScript (strict mode)
- **Database**: Oracle Database (via TypeORM + oracledb driver)
- **Styling**: Tailwind CSS
- **Auth**: JWT (jsonwebtoken) + bcryptjs + 2FA (speakeasy)
- **UI**: lucide-react icons, react-hot-toast notifications
- **Charts**: recharts
- **PDF/Receipts**: html2canvas + jspdf
- **Email**: nodemailer

### Project Structure
```
src/
├── app/
│   ├── (dashboard)/          # Protected dashboard routes
│   │   ├── layout.tsx        # Dashboard layout with Sidebar + auth guard
│   │   ├── dashboard/        # Analytics dashboard
│   │   ├── pos/              # Point of Sale interface
│   │   ├── products/         # Product CRUD
│   │   ├── customers/        # Customer CRUD
│   │   └── sales/            # Sales history
│   ├── super-admin/          # Super admin only routes
│   ├── api/                  # API routes
│   │   ├── auth/             # Login, 2FA, reset password, verify email
│   │   ├── products/
│   │   ├── customers/
│   │   ├── sales/
│   │   ├── shops/
│   │   ├── staff/
│   │   └── stats/
│   ├── globals.css
│   ├── layout.tsx            # Root layout with AuthProvider + Toaster
│   └── page.tsx              # Login/Register page
├── components/
│   ├── Sidebar.tsx           # Role-based navigation
│   ├── ProductForm.tsx
│   ├── CustomerForm.tsx
│   ├── KpiCard.tsx
│   └── Receipt.tsx
├── contexts/
│   └── AuthContext.tsx       # Client-side auth state (localStorage + JWT)
├── lib/
│   ├── auth.ts               # JWT, bcrypt, 2FA helpers
│   ├── datasource.ts         # TypeORM Oracle DataSource singleton
│   ├── entities/             # TypeORM entities (User, Plu, Shop, Sale, etc.)
│   ├── types.ts              # Shared TypeScript interfaces
│   └── utils.ts              # Formatters, helpers
└── types/
    └── global.d.ts
```

### Database Schema (Oracle)
- **USERS** - Authentication, roles (super_admin, shop_admin, cashier), 2FA
- **PLUS** - Products (PLU = Price Look-Up code)
- **DEPARTMENTS** - Product categories
- **SHOPS** - Multi-shop support
- **VIPS** - Customers (loyalty)
- **SALES** - Transactions

## Development Rules

### Code Style & Conventions

1. **TypeScript Strict Mode** - Enforced via tsconfig.json
2. **No `any` types** - Use proper interfaces from `src/lib/types.ts`
3. **Path Aliases** - Use `@/` for `src/` imports (configured in tsconfig.json)
4. **Component Naming** - PascalCase for components, camelCase for functions/variables
5. **Client Components** - Mark with `"use client"` at top when needed
6. **Server Components** - Default (no directive), use for data fetching

### Authentication & Authorization

1. **JWT Tokens** - 24h expiry, stored in localStorage
2. **Roles**: `super_admin` > `shop_admin` > `cashier`
3. **Auth Guards**:
   - Client: `useAuth()` hook + `useEffect` redirect in `(dashboard)/layout.tsx`
   - Server: `getAuthUser(req)` in API routes
4. **2FA** - Optional TOTP (speakeasy), enforced per-user
5. **Session Persistence** - localStorage keys: `shopx_token`, `shopx_user`

### API Patterns

1. **Error Handling** - Try/catch with `NextResponse.json({ error }, { status })`
2. **Auth Check** - `getAuthUser(req)` at start of every protected route
3. **Role-Based Access** - `requireRole(user, allowedRoles)` helper
4. **Shop Scoping** - Non-super_admin queries filtered by `user.shopId`
5. **Validation** - Manual checks (no Zod/validation library currently)

### Database (TypeORM + Oracle)

1. **Entity Definitions** - Decorators in `src/lib/entities/*.ts`
2. **DataSource** - Singleton pattern in `datasource.ts`
3. **Column Names** - Oracle convention: UPPER_SNAKE_CASE
4. **No Synchronize** - `synchronize: false` (migrations via SQL scripts)
5. **Connection** - Environment variables: `ORACLE_USER`, `ORACLE_PASSWORD`, `ORACLE_CONNECT_STRING`

### UI/UX Patterns

1. **Layout** - Sidebar (fixed, 256px) + Main content (flex-1)
2. **Colors** - Emerald-600 primary, Slate grays, semantic colors for states
3. **Forms** - Controlled components, inline validation, toast feedback
4. **Loading States** - Spinner components during async operations
5. **Responsive** - Mobile-first Tailwind breakpoints

### POS Specific Rules

1. **Barcode Scanning** - Enter key on search input triggers product lookup
2. **Stock Validation** - Real-time checks on add/update quantity
3. **Receipt Number** - Generated via `generateReceiptNumber()` (timestamp + random)
4. **Payment Methods** - cash | card | mobile
5. **Tax** - Currently 0% (TAX_RATE constant)

## Accounting Rules & Principles

### Double-Entry Bookkeeping Rules

Every financial transaction MUST follow double-entry principles:

1. **Dual Aspect** - Every transaction affects at least two accounts (Debit + Credit)
2. **Accounting Equation** - Assets = Liabilities + Equity (must always balance)
3. **Debit/Credit Rules**:
   - **Assets**: Increase = Debit, Decrease = Credit
   - **Liabilities**: Increase = Credit, Decrease = Debit
   - **Equity**: Increase = Credit, Decrease = Debit
   - **Revenue**: Increase = Credit, Decrease = Debit
   - **Expenses**: Increase = Debit, Decrease = Credit

### Chart of Accounts (Required Structure)

| Account Type | Prefix | Examples |
|--------------|--------|----------|
| **Assets** | 1xxx | 1000 Cash, 1100 Accounts Receivable, 1200 Inventory, 1300 POS Float |
| **Liabilities** | 2xxx | 2000 Accounts Payable, 2100 Sales Tax Payable, 2200 Gift Cards |
| **Equity** | 3xxx | 3000 Owner's Equity, 3100 Retained Earnings |
| **Revenue** | 4xxx | 4000 Sales Revenue, 4100 Discounts Given, 4200 Loyalty Redemptions |
| **COGS** | 5xxx | 5000 Cost of Goods Sold, 5100 Inventory Shrinkage |
| **Expenses** | 6xxx | 6000 Rent, 6100 Utilities, 6200 Payroll, 6300 Payment Fees |

### Transaction Posting Rules

#### Sale Transaction (POS)
```
DR  1000 Cash / 1100 Accounts Receivable (customer)    $Total
DR  5000 Cost of Goods Sold                            $COGS
    CR  4000 Sales Revenue                             $Subtotal
    CR  1200 Inventory                                 $COGS
    CR  2100 Sales Tax Payable                         $Tax
    CR  4100 Discounts Given                           $Discount
    CR  2200 Gift Cards / Loyalty                      $Redemptions
```

#### Payment Received (Customer Payment on Account)
```
DR  1000 Cash                                          $Amount
    CR  1100 Accounts Receivable                       $Amount
```

#### Inventory Purchase
```
DR  1200 Inventory                                     $Cost
    CR  1000 Cash / 2000 Accounts Payable              $Cost
```

#### Payment to Vendor
```
DR  2000 Accounts Payable                              $Amount
    CR  1000 Cash                                      $Amount
```

#### Expense Payment
```
DR  6xxx Expense Account                               $Amount
    CR  1000 Cash / 2000 Accounts Payable              $Amount
```

#### End-of-Day POS Reconciliation
```
DR  1000 Cash (actual counted)                         $Actual
    CR  1300 POS Float (starting float)                $Starting
    CR  4000 Sales Revenue (calculated)                $Expected
    DR/CR 6300 Cash Over/Short                         $Difference
```

### Accounting Principles (GAAP/IFRS Compliant)

1. **Accrual Basis** - Record revenue when earned, expenses when incurred (not cash basis)
2. **Consistency** - Same accounting methods period-to-period
3. **Going Concern** - Assume business continues operating
4. **Matching Principle** - Match expenses to revenue in same period
5. **Materiality** - Record all material transactions
6. **Conservatism** - Recognize losses early, gains when realized
7. **Full Disclosure** - All relevant info in financial statements
8. **Monetary Unit** - Record in stable currency (USD)
9. **Time Period** - Reports for specific periods (monthly/quarterly/annual)
10. **Entity Concept** - Business separate from owner

### ShopX POS Specific Accounting Rules

1. **Per-Shop Books** - Each shop maintains separate ledger (shopId on all entries)
2. **Cash Basis POS** - POS records cash sales immediately; credit sales create AR
3. **Inventory Valuation** - FIFO (First-In-First-Out) for COGS calculation
4. **Tax Collection** - Sales tax collected = Liability (2100), not Revenue
5. **Discounts** - Record as contra-revenue (4100), not expense
6. **Loyalty Points** - Deferred revenue until redeemed (2200)
7. **Gift Cards** - Deferred revenue until redeemed (2200)
8. **Payment Processing Fees** - Net revenue recorded, fees as expense (6300)
9. **Refunds/Returns** - Reverse original entry (not negative revenue)
10. **Audit Trail** - Every journal entry immutable, linked to source (saleId, userId, timestamp)

### Journal Entry Structure (Database)

```typescript
interface JournalEntry {
  id: string;              // UUID
  shopId: string;          // Shop identifier
  date: Date;              // Transaction date
  reference: string;       // Sale ID, PO #, etc.
  referenceType: 'SALE' | 'PAYMENT' | 'PURCHASE' | 'EXPENSE' | 'ADJUSTMENT' | 'RECONCILIATION';
  lines: JournalLine[];    // Min 2 lines (Debit + Credit)
  createdBy: string;       // User ID
  createdAt: Date;
  posted: boolean;         // Posted to GL
  reversed: boolean;       // If reversing entry
  reversalOf?: string;     // Original entry ID
}

interface JournalLine {
  accountCode: string;     // e.g., "1000", "4000"
  debit: number;           // Amount (positive)
  credit: number;          // Amount (positive)
  description: string;
  // Either debit OR credit > 0, never both
}
```

### Validation Rules (Enforced in Code)

1. **Balanced Entry** - Sum(debits) === Sum(credits) for every entry
2. **Min 2 Lines** - Every entry has ≥ 2 lines
3. **Valid Accounts** - Account codes must exist in Chart of Accounts
4. **Shop Scope** - Entry.shopId matches line account scope (if applicable)
5. **Date Integrity** - Entry date ≤ today (no future dating)
6. **Immutability** - Posted entries cannot be modified (only reversed)
7. **Period Lock** - Closed periods cannot accept new entries

### Reporting Requirements

1. **Daily** - POS Reconciliation, Sales Summary, Cash Position
2. **Monthly** - Trial Balance, P&L, Balance Sheet, AR Aging, AP Aging
3. **Quarterly** - Tax Returns, Payroll Reports
4. **Annual** - Full Financial Statements, Audit Prep

### Implementation Checklist (Future)

- [ ] Journal Entry entity + repository
- [ ] Chart of Accounts entity + seed data
- [ ] Posting service (create entries from POS events)
- [ ] Trial Balance report
- [ ] P&L / Balance Sheet generators
- [ ] Period close / lock functionality
- [ ] Reversal workflow
- [ ] Audit log for all GL changes

### Environment Variables (Add to .env)

```env
# Accounting
DEFAULT_CURRENCY=USD
FISCAL_YEAR_START=01-01
ACCOUNTING_BASIS=accrual
```

### Environment Variables Required

```env
# Database
ORACLE_USER=shopx
ORACLE_PASSWORD=shopx123
ORACLE_CONNECT_STRING=localhost:1521/XEPDB1

# Auth
JWT_SECRET=shopx-dev-secret-change-in-production

# Email (for password reset, verification)
SMTP_HOST=
SMTP_PORT=
SMTP_USER=
SMTP_PASS=
SMTP_FROM=
```

### Scripts
```json
{
  "dev": "next dev",
  "build": "next build",
  "start": "next start",
  "lint": "next lint"
}
```

## Key Files Reference

| File | Purpose |
|------|---------|
| `src/app/layout.tsx` | Root layout, AuthProvider, Toaster |
| `src/contexts/AuthContext.tsx` | Client auth state, login/logout/2FA |
| `src/lib/auth.ts` | JWT, bcrypt, 2FA, role helpers |
| `src/lib/datasource.ts` | Oracle TypeORM connection |
| `src/lib/types.ts` | Shared TypeScript interfaces |
| `src/app/(dashboard)/layout.tsx` | Dashboard auth guard + Sidebar |
| `src/components/Sidebar.tsx` | Role-based navigation |
| `src/app/(dashboard)/pos/page.tsx` | Main POS interface |
| `src/app/api/auth/login/route.ts` | Login endpoint with 2FA check |

## Change Log

### 2026-08-23 - Initial Documentation
- Created PROJECT_RULES.md with full project summary
- Documented architecture, conventions, and patterns

---

*This file should be updated when significant architectural changes are made.*