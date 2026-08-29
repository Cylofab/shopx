import { NextRequest, NextResponse } from "next/server";
import { getDataSource } from "@/lib/datasource";
import { getAuthUser, requireRole } from "@/lib/auth";
import { getBalanceSheet } from "@/lib/erp/reports";

export async function GET(req: NextRequest) {
  const user = getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!requireRole(user, ["shop_admin"])) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    const url = new URL(req.url);
    const asOf = url.searchParams.get("asOf") || undefined;
    const shopId = user.role === "super_admin" ? (url.searchParams.get("shopId") || user.shopId) : user.shopId;
    if (!shopId) return NextResponse.json({ error: "shopId required" }, { status: 400 });
    const ds = await getDataSource();
    const result = await getBalanceSheet(ds.manager, shopId, asOf);
    const balanced = Math.abs(result.assets - (result.liabilities + result.equity)) < 0.01;
    return NextResponse.json({ ...result, balanced, shopId, asOf });
  } catch (err) {
    console.error("BS", err);
    return NextResponse.json({ error: "Failed to generate balance sheet" }, { status: 500 });
  }
}
