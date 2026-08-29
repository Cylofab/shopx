import { NextRequest, NextResponse } from "next/server";
import { getDataSource } from "@/lib/datasource";
import { getAuthUser, requireRole } from "@/lib/auth";
import { getTrialBalance } from "@/lib/erp/reports";

export async function GET(req: NextRequest) {
  const user = getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!requireRole(user, ["shop_admin"])) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    const url = new URL(req.url);
    const from = url.searchParams.get("from") || undefined;
    const to = url.searchParams.get("to") || undefined;
    const shopId = user.role === "super_admin" ? (url.searchParams.get("shopId") || user.shopId) : user.shopId;
    if (!shopId) return NextResponse.json({ error: "shopId required" }, { status: 400 });
    const ds = await getDataSource();
    const result = await getTrialBalance(ds.manager, shopId, from, to);
    const balanced = Math.abs(result.totals.debit - result.totals.credit) < 0.01;
    return NextResponse.json({ ...result, balanced, shopId, from, to });
  } catch (err) {
    console.error("TB report", err);
    return NextResponse.json({ error: "Failed to generate trial balance" }, { status: 500 });
  }
}
