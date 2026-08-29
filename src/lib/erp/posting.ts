import { EntityManager, In } from "typeorm";
import { JournalEntry } from "@/lib/entities/JournalEntry";
import { JournalLine } from "@/lib/entities/JournalLine";
import { Account } from "@/lib/entities/Account";
import { FiscalPeriod } from "@/lib/entities/FiscalPeriod";

export type PostingLine = { accountCode: string; debit: number; credit: number; description: string };

export function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).substring(2, 10);
}

function round2(n: number): number { return Math.round(n * 100) / 100; }

export function validatePostingLines(lines: PostingLine[]): string | null {
  if (!lines || lines.length < 2) return "At least 2 lines required";
  for (const l of lines) {
    if ((l.debit > 0 && l.credit > 0) || (l.debit === 0 && l.credit === 0)) return `Line ${l.accountCode}: exactly one of debit/credit must be >0`;
    if (l.debit < 0 || l.credit < 0) return "Amounts must be positive";
  }
  const sumD = round2(lines.reduce((s, l) => s + l.debit, 0));
  const sumC = round2(lines.reduce((s, l) => s + l.credit, 0));
  if (sumD !== sumC) return `Unbalanced: debits ${sumD} != credits ${sumC}`;
  return null;
}

export async function isPeriodClosed(manager: EntityManager, shopId: string, entryDateIso: string): Promise<boolean> {
  const repo = manager.getRepository(FiscalPeriod);
  const period = await repo.findOne({ where: { shopId, status: "CLOSED" } as never });
  // simple: if any closed period contains date -> blocked; for MVP check string compare
  if (!period) return false;
  const d = entryDateIso;
  // if d within closed period range, consider closed
  const periods = await repo.find({ where: { shopId, status: "CLOSED" } as never });
  for (const p of periods) {
    if (p.startDate && p.endDate && d >= p.startDate && d <= p.endDate) return true;
  }
  return false;
}

export async function createJournalEntry(
  manager: EntityManager,
  args: {
    shopId: string;
    entryDate?: string;
    reference?: string;
    referenceType: string;
    description?: string;
    createdBy?: string;
    lines: PostingLine[];
  }
): Promise<JournalEntry> {
  const err = validatePostingLines(args.lines);
  if (err) throw new Error(err);
  if (!args.shopId) throw new Error("shopId required");
  const entryDate = args.entryDate || new Date().toISOString();
  if (new Date(entryDate) > new Date()) throw new Error("Entry date cannot be in future");
  if (await isPeriodClosed(manager, args.shopId, entryDate)) throw new Error("Fiscal period closed");

  const accountRepo = manager.getRepository(Account);
  const codes = Array.from(new Set(args.lines.map(l => l.accountCode)));
  const accounts = codes.length ? await accountRepo.find({ where: { code: In(codes) } as never }) : [];
  const found = new Set(accounts.map((a: Account) => a.code));
  // allow missing if not yet seeded? For strict validation require existence
  for (const c of codes) if (!found.has(c)) throw new Error(`Invalid account ${c}`);

  const id = generateId();
  const now = new Date().toISOString();
  const entry: Partial<JournalEntry> = {
    id,
    shopId: args.shopId,
    entryDate,
    reference: args.reference,
    referenceType: args.referenceType,
    description: args.description,
    createdBy: args.createdBy,
    createdAt: now,
    posted: 1,
    reversed: 0,
  };
  await manager.getRepository(JournalEntry).insert(entry as JournalEntry);
  const lineRows: Partial<JournalLine>[] = args.lines.map(l => ({
    id: generateId(),
    entryId: id,
    accountCode: l.accountCode,
    debit: round2(l.debit),
    credit: round2(l.credit),
    description: l.description,
    shopId: args.shopId,
  }));
  await manager.getRepository(JournalLine).insert(lineRows as JournalLine[]);
  const saved = await manager.getRepository(JournalEntry).findOne({ where: { id } as never });
  if (!saved) throw new Error("Failed to create journal");
  return saved;
}

export async function reverseJournalEntry(
  manager: EntityManager,
  entryId: string,
  shopId: string,
  userId: string
): Promise<JournalEntry> {
  const entryRepo = manager.getRepository(JournalEntry);
  const lineRepo = manager.getRepository(JournalLine);
  const orig = await entryRepo.findOne({ where: { id: entryId, shopId } as never });
  if (!orig) throw new Error("Entry not found");
  if (orig.reversed) throw new Error("Already reversed");
  if (orig.posted !== 1) throw new Error("Only posted entries can be reversed");
  const lines = await lineRepo.find({ where: { entryId } as never });
  if (!lines.length) throw new Error("No lines to reverse");
  const revLines: PostingLine[] = lines.map((l: JournalLine) => ({
    accountCode: l.accountCode,
    // swap debit/credit
    debit: l.credit,
    credit: l.debit,
    description: `Reversal of ${orig.reference || orig.id}: ${l.description || ""}`.trim(),
  }));
  const rev = await createJournalEntry(manager, {
    shopId,
    reference: orig.reference,
    referenceType: orig.referenceType,
    description: `Reversal of ${orig.id}`,
    createdBy: userId,
    lines: revLines,
  });
  // link
  await entryRepo.update({ id: rev.id } as never, { reversalOf: orig.id } as never);
  await entryRepo.update({ id: orig.id } as never, { reversed: 1 } as never);
  return rev;
}

// Helpers for sale posting per PROJECT_RULES.md:148
export function buildSalePosting(params: {
  total: number;
  subtotal: number;
  discount: number;
  tax: number;
  cogs: number;
  paymentMethod: string;
  customerId?: string;
}): PostingLine[] {
  const { total, subtotal, discount, tax, cogs } = params;
  const lines: PostingLine[] = [];
  // DR Cash / AR
  const drAccount = params.customerId ? "1100" : "1000";
  const drDesc = params.customerId ? "Accounts Receivable - sale" : "Cash - sale";
  lines.push({ accountCode: drAccount, debit: round2(total), credit: 0, description: drDesc });
  if (cogs > 0) lines.push({ accountCode: "5000", debit: round2(cogs), credit: 0, description: "COGS" });
  lines.push({ accountCode: "4000", debit: 0, credit: round2(subtotal), description: "Sales Revenue" });
  if (cogs > 0) lines.push({ accountCode: "1200", debit: 0, credit: round2(cogs), description: "Inventory" });
  if (tax > 0) lines.push({ accountCode: "2100", debit: 0, credit: round2(tax), description: "Sales Tax Payable" });
  if (discount > 0) lines.push({ accountCode: "4100", debit: 0, credit: round2(discount), description: "Discounts Given" });
  // caller adds loyalty/gift if needed
  return lines;
}
