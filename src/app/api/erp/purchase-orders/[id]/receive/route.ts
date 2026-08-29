import { NextRequest, NextResponse } from "next/server";
import { getDataSource } from "@/lib/datasource";
import { PurchaseOrder } from "@/lib/entities/PurchaseOrder";
import { PurchaseOrderLine } from "@/lib/entities/PurchaseOrderLine";
import { Plu } from "@/lib/entities/Plu";
import { StockLedger } from "@/lib/entities/StockLedger";
import { getAuthUser, requireRole } from "@/lib/auth";
import { createJournalEntry, generateId } from "@/lib/erp/posting";

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const user = getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!requireRole(user, ["shop_admin"])) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const ds = await getDataSource();
  const runner = ds.createQueryRunner();
  await runner.connect();
  await runner.startTransaction();
  try {
    const poRepo = runner.manager.getRepository(PurchaseOrder);
    const po = await poRepo.findOne({ where: { id: params.id } as never });
    if (!po) { await runner.rollbackTransaction(); return NextResponse.json({ error: "PO not found" }, { status: 404 }); }
    if (po.status === "RECEIVED") { await runner.rollbackTransaction(); return NextResponse.json({ error: "Already received" }, { status: 400 }); }
    if (user.role !== "super_admin" && po.shopId !== user.shopId) { await runner.rollbackTransaction(); return NextResponse.json({ error: "Forbidden" }, { status: 403 }); }

    const lines = await runner.manager.getRepository(PurchaseOrderLine).find({ where: { poId: po.id } as never });
    const now = new Date().toISOString();

    for (const l of lines) {
      await runner.manager.createQueryBuilder().update(Plu).set({ stock: () => "stock + :qty" }).where("pluCode = :id", { id: l.pluCode }).setParameters({ qty: l.quantity }).execute();
      await runner.manager.getRepository(StockLedger).insert({
        id: generateId(), pluCode: l.pluCode, qtyDelta: l.quantity, costDelta: l.lineTotal, reason: "PURCHASE", refId: po.id, shopId: po.shopId, createdAt: now, createdBy: user.userId,
      } as StockLedger);
    }

    // ledger: DR Inventory CR Cash/AP
    if (po.shopId) {
      try {
        await createJournalEntry(runner.manager, {
          shopId: po.shopId, entryDate: now, reference: po.id, referenceType: "PURCHASE",
          description: `Purchase ${po.id} supplier ${po.supplierId}`,
          createdBy: user.userId,
          lines: [
            { accountCode: "1200", debit: po.total, credit: 0, description: "Inventory purchase" },
            { accountCode: "1000", debit: 0, credit: po.total, description: "Cash/AP purchase" },
          ],
        });
      } catch (e) { console.warn("purchase posting skipped", e); }
    }

    await poRepo.update({ id: po.id } as never, { status: "RECEIVED" } as never);
    await runner.commitTransaction();
    return NextResponse.json({ success: true });
  } catch (err) {
    await runner.rollbackTransaction();
    console.error("PO receive", err);
    const msg = err instanceof Error ? err.message : "Receive failed";
    return NextResponse.json({ error: msg }, { status: 400 });
  } finally { await runner.release(); }
}
