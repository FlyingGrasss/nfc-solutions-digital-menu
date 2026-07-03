import { NextRequest, NextResponse } from "next/server";
import { addStaff, deleteStaff, listStaff } from "@/lib/store";
import type { StaffRole } from "@/lib/types";

const roles: StaffRole[] = ["admin", "garson", "kasiyer", "mutfak", "bar"];

export async function GET(request: NextRequest) {
  const roleParam = new URL(request.url).searchParams.get("role");
  const role = roles.includes(roleParam as StaffRole) ? (roleParam as StaffRole) : undefined;
  const staff = await listStaff(role);
  return NextResponse.json({ staff });
}

export async function POST(request: NextRequest) {
  const body = (await request.json()) as { name?: string; password?: string; role?: StaffRole };
  if (!body.name?.trim() || !body.password || !body.role || !roles.includes(body.role)) {
    return NextResponse.json({ error: "Ad, şifre ve rol gerekli." }, { status: 400 });
  }
  const member = await addStaff({ name: body.name.trim(), password: body.password, role: body.role });
  return NextResponse.json({ member }, { status: 201 });
}

export async function DELETE(request: NextRequest) {
  const id = new URL(request.url).searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Personel id gerekli." }, { status: 400 });
  }
  await deleteStaff(id);
  return NextResponse.json({ ok: true });
}
