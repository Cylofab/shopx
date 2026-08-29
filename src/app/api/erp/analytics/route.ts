import { NextRequest, NextResponse } from "next/server";
import { getDataSource } from "@/lib/datasource";
import { Sale } from "@/lib/entities/Sale";
import { Plu } from "@/lib/entities/Plu";
import { Vip } from "@/lib/entities/Vip";
import { JournalEntry } from "@/lib/entities/JournalEntry";
import { JournalLine } from "@/lib/entities/JournalLine";
import { getAuthUser, requireRole } from "@/lib/auth";
import { getTrialBalance } from "@/lib/erp/reports";

export async function GET(req: NextRequest) {
  const user = getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!requireRole(user, ["shop_admin"])) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    const ds = await getDataSource();
    const url = new URL(req.url);
    const shopId = user.role === "super_admin" ? (url.searchParams.get("shopId") || user.shopId) : user.shopId;
    if (!shopId) return NextResponse.json({ error: "shopId required" }, { status: 400 });
    const from = url.searchParams.get("from") || undefined;
    const to = url.searchParams.get("to") || undefined;

    const saleRepo = ds.getRepository(Sale);
    const pluRepo = ds.getRepository(Plu);
    const vipRepo = ds.getRepository(Vip);
    const where: Record<string, unknown> = { shopId };
    const sales = await saleRepo.find({ where: where as never, order: { createdAt: "DESC" } });
    // date filter for BA trends (use sale date string compare)
    let filtered = sales;
    if (from) filtered = filtered.filter(s => (s.createdAt||"") >= from);
    if (to) filtered = filtered.filter(s => (s.createdAt||"") <= to);

    let totalRevenue = 0, totalOrders = filtered.length, todaySales = 0;
    const today = new Date(); today.setHours(0,0,0,0);
    const byDate: Record<string, number> = {};
    const byCategory: Record<string, number> = {};
    const byPayment: Record<string, number> = {};
    for (const s of filtered) {
      const amt = s.total || 0;
      totalRevenue += amt;
      const d = new Date(s.createdAt || "").toLocaleDateString("en-CA"); // YYYY-MM-DD
      byDate[d] = (byDate[d]||0)+ amt;
      byPayment[s.paymentMethod||"unknown"] = (byPayment[s.paymentMethod||"unknown"]||0)+ amt;
      const sd = new Date(s.createdAt||"");
      if (sd >= today) todaySales += amt;
      try {
        const items = s.itemsJson ? JSON.parse(s.itemsJson) : [];
        for (const it of items) byCategory[it.name||it.productId] = (byCategory[it.name||it.productId]||0)+ (it.subtotal||0);
      } catch {}
    }
    const salesTrend = Object.entries(byDate).map(([date,amount])=>({date,amount})).sort((a,b)=>a.date.localeCompare(b.date)).slice(-14);
    const topProducts = Object.entries(byCategory).map(([name,value])=>({name,value})).sort((a,b)=>b.value-a.value).slice(0,5);
    const paymentMix = Object.entries(byPayment).map(([name,value])=>({name,value}));

    const productCount = await pluRepo.count({ where: where as never });
    const customerCount = await vipRepo.count({ where: where as never });
    const lowStock = await pluRepo.find({ where: where as never });
    const lowStockList = lowStock.filter(p=> (p.stock||0) <= (p.bottomStock||5) ).slice(0,10).map(p=>({name:p.pluName, code:p.pluCode, stock:p.stock}));

    // ERP BA: COGS / margin from ledger if available
    let grossProfit = 0, netIncome = 0;
    try {
      const tb = await getTrialBalance(ds.manager, shopId, from, to);
      let rev=0, cogs=0, exp=0;
      for (const r of tb.rows) {
        if (r.type==="REVENUE") rev+= (r.credit - r.debit);
        else if (r.type==="COGS") cogs+= (r.debit - r.credit);
        else if (r.type==="EXPENSE") exp+= (r.debit - r.credit);
      }
      grossProfit = rev - cogs;
      netIncome = grossProfit - exp;
    } catch {}

    return NextResponse.json({
      shopId, from, to,
      kpi: { totalRevenue, totalOrders, totalProducts: productCount, totalCustomers: customerCount, todaySales, grossProfit, netIncome },
      salesTrend, topProducts, paymentMix, lowStock: lowStockList
    });
  } catch (err) {
    console.error("Analytics", err);
    return NextResponse.json({ error: "Failed to fetch analytics" }, { status: 500 });
  }
}
