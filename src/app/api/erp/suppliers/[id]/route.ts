import { NextRequest, NextResponse } from "next/server";
import { getDataSource } from "@/lib/datasource";
import { Supplier } from "@/lib/entities/Supplier";
import { getAuthUser, requireRole } from "@/lib/auth";

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const user = getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!requireRole(user, ["shop_admin"])) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    const body = await req.json();
    const ds = await getDataSource();
    const repo = ds.getRepository(Supplier);
    const existing = await repo.findOne({ where: { id: params.id } as never });
    if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (user.role !== "super_admin" && existing.shopId !== user.shopId) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    await repo.update({ id: params.id } as never, {
      name: body.name ?? existing.name,
      email: body.email ?? existing.email,
      phone: body.phone ?? existing.phone,
      address: body.address ?? existing.address,
      isActive: body.isActive ?? existing.isActive,
    } as never);
    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json({ error: "Update failed" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const user = getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!requireRole(user, ["shop_admin"])) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    const ds = await getDataSource();
    const repo = ds.getRepository(Supplier);
    const existing = await repo.findOne({ where: { id: params.id } as never });
    if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (user.role !== "super_admin" && existing.shopId !== user.shopId) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    await repo.update({ id: params.id } as never, { isActive: 0 } as never);
    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json({ error: "Delete failed" }, { status: 500 });
  }
}
