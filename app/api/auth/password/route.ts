import { NextRequest, NextResponse } from "next/server";
import { authorizeRestaurantSession, passwordsMatch, restaurantAuthResponse, roleSets } from "@/lib/auth";
import { listStaff, updateStaffPassword } from "@/lib/store";

export const runtime = "nodejs";

export async function PATCH(request: NextRequest) {
  const body = (await request.json()) as {
    currentPassword?: string;
    newPassword?: string;
    confirmPassword?: string;
    restaurantSlug?: string | null;
  };
  const access = await authorizeRestaurantSession(body.restaurantSlug, request, roleSets.admin);
  if (!access.ok) return restaurantAuthResponse(access);

  const currentPassword = body.currentPassword ?? "";
  const newPassword = body.newPassword ?? "";
  const confirmPassword = body.confirmPassword ?? "";
  if (!currentPassword || !newPassword || !confirmPassword) {
    return NextResponse.json({ error: "Mevcut şifre ve yeni şifre gerekli." }, { status: 400 });
  }
  if (newPassword.length < 8) {
    return NextResponse.json({ error: "Yeni şifre en az 8 karakter olmalı." }, { status: 400 });
  }
  if (newPassword !== confirmPassword) {
    return NextResponse.json({ error: "Yeni şifre tekrarı eşleşmiyor." }, { status: 400 });
  }

  const member = (await listStaff(undefined, access.session.restaurantSlug)).find((staff) => staff.id === access.session.id);
  if (!member || !passwordsMatch(currentPassword, member.password)) {
    return NextResponse.json({ error: "Mevcut şifre hatalı." }, { status: 401 });
  }
  if (passwordsMatch(newPassword, member.password)) {
    return NextResponse.json({ error: "Yeni şifre mevcut şifreyle aynı olamaz." }, { status: 400 });
  }

  await updateStaffPassword(member.id, newPassword, access.session.restaurantSlug);
  return NextResponse.json({ ok: true });
}
