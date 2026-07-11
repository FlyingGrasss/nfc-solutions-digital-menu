import { NextRequest, NextResponse } from "next/server";
import { createSessionToken, passwordsMatch, sessionCookieName } from "@/lib/auth";
import { listStaff } from "@/lib/store";

export async function POST(request: NextRequest) {
  const body = (await request.json()) as { name?: string; password?: string; next?: string; restaurantSlug?: string };
  const name = body.name?.trim();
  if (!name || !body.password) {
    return NextResponse.json({ error: "Ad ve şifre gerekli." }, { status: 400 });
  }
  const restaurantSlug = body.restaurantSlug?.trim().toLocaleLowerCase("tr-TR");
  if (!restaurantSlug) {
    return NextResponse.json({ error: "Restoran bilgisi gerekli." }, { status: 400 });
  }
  const staff = await listStaff(undefined, restaurantSlug);
  const member = staff.find((row) => row.name.toLocaleLowerCase("tr-TR") === name.toLocaleLowerCase("tr-TR"));
  if (!member) {
    return NextResponse.json({ error: "Giriş bilgileri hatalı." }, { status: 401 });
  }

  if (!passwordsMatch(body.password, member.password)) {
    return NextResponse.json({ error: "Giriş bilgileri hatalı." }, { status: 401 });
  }

  const resolvedSlug = restaurantSlug;
  const token = createSessionToken({ id: member.id, name: member.name, role: member.role, restaurantSlug: resolvedSlug });
  const fallback = member.role === "admin" ? `/${resolvedSlug}/admin` : `/${resolvedSlug}/staff/${member.role}`;
  const next = body.next?.startsWith("/") ? body.next : fallback;
  const response = NextResponse.json({ ok: true, next, user: { id: member.id, name: member.name, role: member.role, restaurantSlug: resolvedSlug } });
  response.cookies.set(sessionCookieName, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 12
  });
  return response;
}
