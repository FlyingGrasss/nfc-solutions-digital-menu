import { NextRequest, NextResponse } from "next/server";
import { authorizeRestaurantSession, restaurantAuthResponse, roleSets } from "@/lib/auth";
import { addStaff, deleteStaff, listStaff } from "@/lib/store";
import type { StaffRole } from "@/lib/types";

const roles: StaffRole[] = ["admin", "garson", "kasiyer", "mutfak", "bar"];

export async function GET(request: NextRequest) {
  const searchParams = new URL(request.url).searchParams;
  const roleParam = searchParams.get("role");
  const restaurant = searchParams.get("restaurant");
  const role = roles.includes(roleParam as StaffRole) ? (roleParam as StaffRole) : undefined;
  const access = await authorizeRestaurantSession(restaurant, request, roleSets.admin);
  if (!access.ok) return restaurantAuthResponse(access);
  const staff = await listStaff(role, access.session.restaurantSlug);
  return NextResponse.json({ staff: staff.map(({ password: _password, ...member }) => member) });
}

export async function POST(request: NextRequest) {
  const body = (await request.json()) as { name?: string; password?: string; role?: StaffRole; restaurantSlug?: string | null };
  const access = await authorizeRestaurantSession(body.restaurantSlug, request, roleSets.admin);
  if (!access.ok) return restaurantAuthResponse(access);
  if (!body.name?.trim() || !body.password || !body.role || !roles.includes(body.role)) {
    return NextResponse.json({ error: "Ad, şifre ve rol gerekli." }, { status: 400 });
  }
  const member = await addStaff({ name: body.name.trim(), password: body.password, role: body.role, restaurantSlug: access.session.restaurantSlug });
  const { password: _password, ...safeMember } = member;
  return NextResponse.json({ member: safeMember }, { status: 201 });
}

export async function DELETE(request: NextRequest) {
  const id = new URL(request.url).searchParams.get("id");
  const restaurant = new URL(request.url).searchParams.get("restaurant");
  if (!id) {
    return NextResponse.json({ error: "Personel id gerekli." }, { status: 400 });
  }
  const access = await authorizeRestaurantSession(restaurant, request, roleSets.admin);
  if (!access.ok) return restaurantAuthResponse(access);
  await deleteStaff(id, access.session.restaurantSlug);
  return NextResponse.json({ ok: true });
}
