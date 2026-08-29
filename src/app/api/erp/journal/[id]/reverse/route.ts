import { NextRequest, NextResponse } from "next/server";
import { getDataSource } from "@/lib/datasource";
import { getAuthUser, requireRole } from "@/lib/auth";
import { reverseJournalEntry } from "@/lib/erp/posting";

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const user = getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!requireRole(user, ["shop_admin"])) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    const shopId = user.shopId || (await req.json().catch(()=>({}))).shopId;
    if (!shopId) return NextResponse.json({ error: "shopId required" }, { status: 400 });
    const ds = await getDataSource();
    const runner = ds.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    try {
      const rev = await reverseJournalEntry(runner.manager, params.id, shopId, user.userId);
      await runner.commitTransaction();
      return NextResponse.json(rev);
    } catch (e) {
      await runner.rollbackTransaction();
      throw e;
    } finally { await runner.release(); }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Reverse failed";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
