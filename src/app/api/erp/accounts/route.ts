import { NextRequest, NextResponse } from "next/server";
import { getDataSource } from "@/lib/datasource";
import { Account } from "@/lib/entities/Account";
import { getAuthUser, requireRole } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const user = getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const ds = await getDataSource();
    const repo = ds.getRepository(Account);
    const where: Record<string, unknown> = {};
    // global accounts (shopId null) visible to all; shop-specific filtered
    // super_admin sees all
    const accounts = await repo.find({ order: { code: "ASC" } });
    // filter per shop if not super_admin: include global + own shop
    const filtered = user.role === "super_admin" ? accounts : accounts.filter(a => !a.shopId || a.shopId === user.shopId);
    return NextResponse.json(filtered);
  } catch (err) {
    console.error("Accounts GET", err);
    return NextResponse.json({ error: "Failed to fetch accounts" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const user = getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!requireRole(user, ["shop_admin"])) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    const body = await req.json();
    if (!body.code || !body.name || !body.type) return NextResponse.json({ error: "code/name/type required" }, { status: 400 });
    if (!/^\d{4}$/.test(body.code)) return NextResponse.json({ error: "code must be 4 digits" }, { status: 400 });
    const ds = await getDataSource();
    const repo = ds.getRepository(Account);
    const exists = await repo.findOne({ where: { code: body.code } as never });
    if (exists) return NextResponse.json({ error: "Account exists" }, { status: 409 });
    const now = new Date().toISOString();
    await repo.insert({
      code: body.code,
      name: body.name,
      type: body.type,
      parentCode: body.parentCode,
      isActive: 1,
      shopId: user.shopId ?? undefined,
      createdAt: now,
    } as Account);
    return NextResponse.json({ code: body.code }, { status: 201 });
  } catch (err) {
    console.error("Accounts POST", err);
    return NextResponse.json({ error: "Failed to create account" }, { status: 500 });
  }
}
