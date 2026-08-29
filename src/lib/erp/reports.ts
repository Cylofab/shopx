import { EntityManager } from "typeorm";
import { JournalEntry } from "@/lib/entities/JournalEntry";
import { JournalLine } from "@/lib/entities/JournalLine";
import { Account } from "@/lib/entities/Account";

export type TrialRow = { code: string; name: string; type: string; debit: number; credit: number; balance: number };

export async function getTrialBalance(manager: EntityManager, shopId: string, from?: string, to?: string): Promise<{ rows: TrialRow[]; totals: { debit: number; credit: number } }> {
  const jeRepo = manager.getRepository(JournalEntry);
  const jlRepo = manager.getRepository(JournalLine);
  const accRepo = manager.getRepository(Account);
  const accounts = await accRepo.find();
  const accMap = new Map(accounts.map(a => [a.code, a]));
  // fetch entries for shop and date range
  const where: Record<string, unknown> = { shopId, posted: 1 };
  let entries = await jeRepo.find({ where: where as never, order: { entryDate: "ASC" } });
  if (from) entries = entries.filter(e => e.entryDate >= from);
  if (to) entries = entries.filter(e => e.entryDate <= to);
  const entryIds = new Set(entries.map(e => e.id));
  if (entryIds.size === 0) return { rows: [], totals: { debit: 0, credit: 0 } };
  // fetch lines for those entries
  const allLines = await jlRepo.find();
  const lines = allLines.filter(l => entryIds.has(l.entryId) && l.shopId === shopId);
  const agg = new Map<string, { debit: number; credit: number }>();
  for (const l of lines) {
    const cur = agg.get(l.accountCode) || { debit: 0, credit: 0 };
    cur.debit += Number(l.debit) || 0;
    cur.credit += Number(l.credit) || 0;
    agg.set(l.accountCode, cur);
  }
  const rows: TrialRow[] = [];
  let totalD = 0, totalC = 0;
  Array.from(agg.entries()).forEach(([code, sums]) => {
    const acc = accMap.get(code);
    const bal = sums.debit - sums.credit;
    rows.push({ code, name: acc?.name || code, type: acc?.type || "UNKNOWN", debit: sums.debit, credit: sums.credit, balance: bal });
    totalD += sums.debit; totalC += sums.credit;
  });
  rows.sort((a,b)=>a.code.localeCompare(b.code));
  return { rows, totals: { debit: totalD, credit: totalC } };
}

export async function getPL(manager: EntityManager, shopId: string, from?: string, to?: string) {
  const tb = await getTrialBalance(manager, shopId, from, to);
  let revenue = 0, cogs = 0, expense = 0;
  for (const r of tb.rows) {
    if (r.type === "REVENUE") revenue += (r.credit - r.debit);
    else if (r.type === "COGS") cogs += (r.debit - r.credit);
    else if (r.type === "EXPENSE") expense += (r.debit - r.credit);
  }
  const grossProfit = revenue - cogs;
  const netIncome = grossProfit - expense;
  return { revenue, cogs, grossProfit, expense, netIncome, rows: tb.rows };
}

export async function getBalanceSheet(manager: EntityManager, shopId: string, asOf?: string) {
  const tb = await getTrialBalance(manager, shopId, undefined, asOf);
  let assets = 0, liabilities = 0, equity = 0, revenue = 0, cogs = 0, expense = 0;
  for (const r of tb.rows) {
    const bal = r.debit - r.credit; // positive = debit balance
    if (r.type === "ASSET") assets += bal;
    else if (r.type === "LIABILITY") liabilities += -bal; // credit balance stored as negative
    else if (r.type === "EQUITY") equity += -bal;
    else if (r.type === "REVENUE") revenue += -bal;
    else if (r.type === "COGS") cogs += bal;
    else if (r.type === "EXPENSE") expense += bal;
  }
  const netIncome = revenue - cogs - expense;
  // equity includes retained earnings + net income
  const totalEquity = equity + netIncome;
  return { assets, liabilities, equity: totalEquity, netIncome, details: tb.rows };
}

export async function getLedger(manager: EntityManager, shopId: string, accountCode: string, from?: string, to?: string) {
  const jeRepo = manager.getRepository(JournalEntry);
  const jlRepo = manager.getRepository(JournalLine);
  const whereEntry: Record<string, unknown> = { shopId, posted: 1 };
  let entries = await jeRepo.find({ where: whereEntry as never, order: { entryDate: "ASC" } });
  if (from) entries = entries.filter(e => e.entryDate >= from);
  if (to) entries = entries.filter(e => e.entryDate <= to);
  const entryMap = new Map(entries.map(e => [e.id, e]));
  const allLines = await jlRepo.find({ where: { accountCode } as never });
  const lines = allLines.filter(l => entryMap.has(l.entryId) && l.shopId === shopId);
  // enrich with entry date/ref
  const enriched = lines.map(l => ({ ...l, entry: entryMap.get(l.entryId) })).sort((a,b)=> (a.entry?.entryDate||"").localeCompare(b.entry?.entryDate||""));
  let running = 0;
  const withBal = enriched.map(l => {
    running += (Number(l.debit) - Number(l.credit));
    return { ...l, runningBalance: running };
  });
  return withBal;
}
