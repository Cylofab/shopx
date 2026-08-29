import { NextRequest, NextResponse } from "next/server";
import { getDataSource } from "@/lib/datasource";
import { PurchaseOrder } from "@/lib/entities/PurchaseOrder";
import { PurchaseOrderLine } from "@/lib/entities/PurchaseOrderLine";
import { getAuthUser, requireRole } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const user = getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!requireRole(user, ["shop_admin"])) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    const ds = await getDataSource();
    const where: Record<string,unknown> = {};
    if (user.role !== "super_admin") where.shopId = user.shopId;
    const url = new URL(req.url);
    const shopId = url.searchParams.get("shopId");
    if (shopId && user.role==="super_admin") where.shopId = shopId;
    const pos = await ds.getRepository(PurchaseOrder).find({ where: where as never, order: { createdAt: "DESC" } });
    // enrich with line counts
    const lineRepo = ds.getRepository(PurchaseOrderLine);
    const allLines = await lineRepo.find();
    const byPo = new Map<string, typeof allLines>();
    for (const l of allLines) {
      const arr = byPo.get(l.poId) || [];
      arr.push(l);
      byPo.set(l.poId, arr);
    }
    const result = pos.map(po => ({ ...po, lines: byPo.get(po.id) || [] }));
    return NextResponse.json(result);
  } catch (err) {
    console.error("PO GET", err);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const user = getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!requireRole(user, ["shop_admin"])) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    const body = await req.json();
    if (!body.supplierId || !body.lines || !Array.isArray(body.lines) || body.lines.length===0) return NextResponse.json({ error: "supplierId and lines required" }, { status: 400 });
    const ds = await getDataSource();
    const runner = ds.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    try {
      const id = Date.now().toString(36)+ Math.random().toString(36).substring(2,8);
      const now = new Date().toISOString();
      const subtotal = body.lines.reduce((s:number,l:{quantity:number;unitCost:number})=> s+ l.quantity*l.unitCost,0);
      const tax = body.tax||0, discount=body.discount||0, total = subtotal+ tax - discount;
      await runner.manager.getRepository(PurchaseOrder).insert({
        id, supplierId: body.supplierId, status: "DRAFT", subtotal, tax, discount, total,
        notes: body.notes, shopId: user.shopId ?? body.shopId, createdBy: user.userId, createdAt: now,
      } as PurchaseOrder);
      for (const l of body.lines) {
        const lid = Date.now().toString(36)+ Math.random().toString(36).substring(2,8);
        await runner.manager.getRepository(PurchaseOrderLine).insert({
          id: lid, poId: id, pluCode: l.pluCode, quantity: l.quantity, unitCost: l.unitCost,
          lineTotal: l.quantity*l.unitCost,
        } as PurchaseOrderLine);
      }
      await runner.commitTransaction();
      return NextResponse.json({ id }, { status: 201 });
    } catch (e) { await runner.rollbackTransaction(); throw e; } finally { await runner.release(); }
  } catch (err) {
    console.error("PO POST", err);
    const msg = err instanceof Error ? err.message : "Failed";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
