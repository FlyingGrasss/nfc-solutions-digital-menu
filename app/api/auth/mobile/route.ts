import { NextRequest, NextResponse } from "next/server";
import { createSessionToken, passwordsMatch } from "@/lib/auth";
import { listStaff } from "@/lib/store";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const body = (await request.json()) as { name?: string; password?: string; restaurantSlug?: string };
  const name = body.name?.trim();
  const restaurantSlug = body.restaurantSlug?.trim().toLocaleLowerCase("tr-TR");
  if (!name || !body.password || !restaurantSlug) {
    return NextResponse.json({ error: "Restoran, ad ve şifre gerekli." }, { status: 400 });
  }

  const staff = await listStaff(undefined, restaurantSlug);
  const member = staff.find((row) => row.name.toLocaleLowerCase("tr-TR") === name.toLocaleLowerCase("tr-TR"));
  if (!member || !passwordsMatch(body.password, member.password)) {
    return NextResponse.json({ error: "Giriş bilgileri hatalı." }, { status: 401 });
  }

  const token = createSessionToken({ id: member.id, name: member.name, role: member.role, restaurantSlug });
  return NextResponse.json({
    token,
    expiresAt: Date.now() + 12 * 60 * 60 * 1000,
    user: { id: member.id, name: member.name, role: member.role, restaurantSlug }
  });
}
