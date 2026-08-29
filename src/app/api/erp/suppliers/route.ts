import { NextRequest, NextResponse } from "next/server";
import { getDataSource } from "@/lib/datasource";
import { Supplier } from "@/lib/entities/Supplier";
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
    const list = await ds.getRepository(Supplier).find({ where: where as never, order: { name: "ASC" } });
    return NextResponse.json(list);
  } catch (err) {
    console.error("Suppliers GET", err);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const user = getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!requireRole(user, ["shop_admin"])) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    const body = await req.json();
    if (!body.name) return NextResponse.json({ error: "name required" }, { status: 400 });
    const ds = await getDataSource();
    const id = Date.now().toString(36)+ Math.random().toString(36).substring(2,8);
    const now = new Date().toISOString();
    await ds.getRepository(Supplier).insert({
      id, name: body.name, email: body.email, phone: body.phone, address: body.address,
      shopId: user.shopId ?? body.shopId, isActive: 1, createdAt: now,
    } as Supplier);
    return NextResponse.json({ id }, { status: 201 });
  } catch (err) {
    console.error("Suppliers POST", err);
    return NextResponse.json({ error: "Failed to create" }, { status: 500 });
  }
}
