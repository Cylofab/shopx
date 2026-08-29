import { NextRequest, NextResponse } from "next/server";
import { getDataSource } from "@/lib/datasource";
import { JournalEntry } from "@/lib/entities/JournalEntry";
import { JournalLine } from "@/lib/entities/JournalLine";
import { getAuthUser, requireRole } from "@/lib/auth";
import { createJournalEntry } from "@/lib/erp/posting";

export async function GET(req: NextRequest) {
  const user = getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!requireRole(user, ["shop_admin"])) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    const ds = await getDataSource();
    const entryRepo = ds.getRepository(JournalEntry);
    const lineRepo = ds.getRepository(JournalLine);
    const url = new URL(req.url);
    const from = url.searchParams.get("from");
    const to = url.searchParams.get("to");
    const limit = Math.min(parseInt(url.searchParams.get("limit") || "50"), 200);
    const where: Record<string, unknown> = {};
    if (user.role !== "super_admin") where.shopId = user.shopId;
    let entries = await entryRepo.find({ where: where as never, order: { entryDate: "DESC" }, take: limit });
    if (from) entries = entries.filter(e => e.entryDate >= from);
    if (to) entries = entries.filter(e => e.entryDate <= to);
    const result = await Promise.all(entries.map(async (e) => {
      const lines = await lineRepo.find({ where: { entryId: e.id } as never });
      return { ...e, lines };
    }));
    return NextResponse.json(result);
  } catch (err) {
    console.error("Journal GET", err);
    return NextResponse.json({ error: "Failed to fetch journal" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const user = getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!requireRole(user, ["shop_admin"])) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    const body = await req.json();
    const { entryDate, reference, referenceType, description, lines } = body;
    if (!referenceType || !lines) return NextResponse.json({ error: "referenceType and lines required" }, { status: 400 });
    const shopId = user.shopId as string;
    if (!shopId && user.role !== "super_admin") return NextResponse.json({ error: "No shop assigned" }, { status: 400 });
    // super_admin must provide shopId in body or query
    const targetShop = shopId || body.shopId;
    if (!targetShop) return NextResponse.json({ error: "shopId required for super_admin" }, { status: 400 });
    const ds = await getDataSource();
    const runner = ds.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    try {
      const entry = await createJournalEntry(runner.manager, {
        shopId: targetShop,
        entryDate,
        reference,
        referenceType,
        description,
        createdBy: user.userId,
        lines,
      });
      const savedLines = await runner.manager.getRepository(JournalLine).find({ where: { entryId: entry.id } as never });
      await runner.commitTransaction();
      return NextResponse.json({ ...entry, lines: savedLines }, { status: 201 });
    } catch (e) {
      await runner.rollbackTransaction();
      throw e;
    } finally { await runner.release(); }
  } catch (err) {
    console.error("Journal POST", err);
    const msg = err instanceof Error ? err.message : "Failed to create entry";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
