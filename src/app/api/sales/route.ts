import { NextRequest, NextResponse } from "next/server";
import { getDataSource } from "@/lib/datasource";
import { Sale } from "@/lib/entities/Sale";
import { Plu } from "@/lib/entities/Plu";
import { Vip } from "@/lib/entities/Vip";
import { StockLedger } from "@/lib/entities/StockLedger";
import { getAuthUser } from "@/lib/auth";
import { buildSalePosting, createJournalEntry, generateId } from "@/lib/erp/posting";

export async function GET(req: NextRequest) {
  const user = getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (user.role === "cashier") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  try {
    const ds = await getDataSource();
    const saleRepo = ds.getRepository(Sale);

    const where: any = {};
    if (user.role !== "super_admin") where.shopId = user.shopId;

    const sales = await saleRepo.find({ where, order: { createdAt: "DESC" } });

    const result = sales.map((sale) => {
      let items: any[] = [];
      if (sale.itemsJson) {
        try { items = JSON.parse(sale.itemsJson); } catch {}
      }
      return {
        id: sale.id,
        items,
        subtotal: sale.subtotal,
        tax: sale.tax,
        discount: sale.discount,
        total: sale.total,
        paymentMethod: sale.paymentMethod,
        customerId: sale.customerId,
        customerName: sale.customerName,
        cashierId: sale.cashierId,
        cashierName: sale.cashierName,
        receiptNumber: sale.receiptNumber,
        createdAt: sale.createdAt,
      };
    });

    return NextResponse.json(result);
  } catch (err) {
    console.error("Sales GET error:", err);
    return NextResponse.json({ error: "Failed to fetch sales" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const user = getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const ds = await getDataSource();
  const queryRunner = ds.createQueryRunner();
  await queryRunner.connect();
  await queryRunner.startTransaction();
  try {
    const body = await req.json();
    const id = Date.now().toString(36) + Math.random().toString(36).substring(2, 10);
    const now = new Date().toISOString();

    // basic validation
    if (!body.items || !Array.isArray(body.items) || body.items.length === 0) {
      await queryRunner.rollbackTransaction();
      return NextResponse.json({ error: "Cart empty" }, { status: 400 });
    }
    if (typeof body.total !== "number" || body.total < 0) {
      await queryRunner.rollbackTransaction();
      return NextResponse.json({ error: "Invalid total" }, { status: 400 });
    }

    await queryRunner.manager.getRepository(Sale).insert({
      id,
      receiptNumber: body.receiptNumber,
      itemsJson: JSON.stringify(body.items),
      subtotal: body.subtotal,
      tax: body.tax || 0,
      discount: body.discount || 0,
      total: body.total,
      paymentMethod: body.paymentMethod,
      customerId: body.customerId || undefined,
      customerName: body.customerName || undefined,
      cashierId: user.userId,
      cashierName: user.name,
      createdAt: now,
      shopId: user.shopId ?? undefined,
    } as Sale);

    // compute COGS from PLU costPrice
    let cogs = 0;
    for (const item of body.items) {
      const plu = await queryRunner.manager.getRepository(Plu).findOne({ where: { pluCode: item.productId } as never });
      const unitCost = plu?.costPrice ?? plu?.purchasePrice ?? 0;
      cogs += (unitCost || 0) * (item.quantity || 0);
    }

    // update stock + stock ledger
    for (const item of body.items || []) {
      await queryRunner.manager
        .createQueryBuilder()
        .update(Plu)
        .set({ stock: () => "stock - :qty" })
        .where("pluCode = :id AND stock >= :qty", { id: item.productId, qty: item.quantity })
        .setParameters({ qty: item.quantity, id: item.productId })
        .execute();
      // ledger entry
      try {
        await queryRunner.manager.getRepository(StockLedger).insert({
          id: generateId(),
          pluCode: item.productId,
          qtyDelta: -Math.abs(item.quantity),
          costDelta: undefined,
          reason: "SALE",
          refId: id,
          shopId: user.shopId ?? undefined,
          createdAt: now,
          createdBy: user.userId,
        } as StockLedger);
      } catch (e) {
        // ignore if table not yet migrated
        console.warn("StockLedger insert skipped", e);
      }
    }

    if (body.customerId) {
      const points = Math.floor(body.total / 10);
      await queryRunner.manager
        .createQueryBuilder()
        .update(Vip)
        .set({ memberPoints: () => "NVL(member_points, 0) + :pts" })
        .where("vipCard = :id", { id: body.customerId })
        .setParameters({ pts: points })
        .execute();
    }

    // double-entry posting (best-effort; if COA missing, log and continue)
    if (user.shopId) {
      try {
        const lines = buildSalePosting({
          total: body.total,
          subtotal: body.subtotal,
          discount: body.discount || 0,
          tax: body.tax || 0,
          cogs,
          paymentMethod: body.paymentMethod,
          customerId: body.customerId,
        });
        await createJournalEntry(queryRunner.manager, {
          shopId: user.shopId,
          entryDate: now,
          reference: id,
          referenceType: "SALE",
          description: `POS sale ${body.receiptNumber || id}`,
          createdBy: user.userId,
          lines,
        });
      } catch (postErr) {
        console.warn("Ledger posting skipped:", postErr);
        // do not rollback sale; allow POS to succeed even if ledger fails (until migration applied)
      }
    }

    await queryRunner.commitTransaction();
    return NextResponse.json({ id }, { status: 201 });
  } catch (err) {
    await queryRunner.rollbackTransaction();
    console.error("Sales POST error:", err);
    return NextResponse.json({ error: "Failed to create sale" }, { status: 500 });
  } finally {
    await queryRunner.release();
  }
}
