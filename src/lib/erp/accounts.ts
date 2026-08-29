import type { Account } from "@/lib/entities/Account";

export const DEFAULT_COA: Omit<Account, "shopId" | "createdAt">[] = [
  { code: "1000", name: "Cash", type: "ASSET", isActive: 1 },
  { code: "1100", name: "Accounts Receivable", type: "ASSET", isActive: 1 },
  { code: "1200", name: "Inventory", type: "ASSET", isActive: 1 },
  { code: "1300", name: "POS Float", type: "ASSET", isActive: 1 },
  { code: "2000", name: "Accounts Payable", type: "LIABILITY", isActive: 1 },
  { code: "2100", name: "Sales Tax Payable", type: "LIABILITY", isActive: 1 },
  { code: "2200", name: "Gift Cards / Loyalty Deferred", type: "LIABILITY", isActive: 1 },
  { code: "3000", name: "Owner's Equity", type: "EQUITY", isActive: 1 },
  { code: "3100", name: "Retained Earnings", type: "EQUITY", isActive: 1 },
  { code: "4000", name: "Sales Revenue", type: "REVENUE", isActive: 1 },
  { code: "4100", name: "Discounts Given", type: "REVENUE", isActive: 1 },
  { code: "4200", name: "Loyalty Redemptions", type: "REVENUE", isActive: 1 },
  { code: "5000", name: "Cost of Goods Sold", type: "COGS", isActive: 1 },
  { code: "5100", name: "Inventory Shrinkage", type: "COGS", isActive: 1 },
  { code: "6000", name: "Rent", type: "EXPENSE", isActive: 1 },
  { code: "6100", name: "Utilities", type: "EXPENSE", isActive: 1 },
  { code: "6200", name: "Payroll", type: "EXPENSE", isActive: 1 },
  { code: "6300", name: "Payment Fees / Cash Over Short", type: "EXPENSE", isActive: 1 },
];
