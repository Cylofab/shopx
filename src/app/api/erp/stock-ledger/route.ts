import { NextRequest, NextResponse } from "next/server";
import { getDataSource } from "@/lib/datasource";
import { StockLedger } from "@/lib/entities/StockLedger";
import { getAuthUser, requireRole } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const user = getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!requireRole(user, ["shop_admin"])) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    const ds = await getDataSource();
    const url = new URL(req.url);
    const pluCode = url.searchParams.get("pluCode");
    const shopId = user.role === "super_admin" ? (url.searchParams.get("shopId") || user.shopId) : user.shopId;
    const where: Record<string,unknown> = {};
    if (shopId) where.shopId = shopId;
    if (pluCode) where.pluCode = pluCode;
    const rows = await ds.getRepository(StockLedger).find({ where: where as never, order: { createdAt: "DESC" }, take: 200 });
    return NextResponse.json(rows);
  } catch (err) {
    console.error("stock-ledger GET", err);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
