import { NextRequest, NextResponse } from "next/server";
import { createSessionToken, passwordsMatch, sessionCookieName } from "@/lib/auth";
import { listStaff } from "@/lib/store";

export async function POST(request: NextRequest) {
  const body = (await request.json()) as { name?: string; password?: string; next?: string };
  const name = body.name?.trim();
  if (!name || !body.password) {
    return NextResponse.json({ error: "Ad ve şifre gerekli." }, { status: 400 });
  }
  const staff = await listStaff();
  const member = staff.find((row) => row.name.toLocaleLowerCase("tr-TR") === name.toLocaleLowerCase("tr-TR"));
  if (!member) {
    return NextResponse.json({ error: "Giriş bilgileri hatalı." }, { status: 401 });
  }

  // For admin accounts, ADMIN_PASSWORD env var takes precedence over the DB password.
  // This lets the password be rotated via env without touching the database.
  const envPassword = member.role === "admin" ? process.env.ADMIN_PASSWORD : undefined;
  const expectedPassword = envPassword ?? member.password;

  if (!passwordsMatch(body.password, expectedPassword)) {
    return NextResponse.json({ error: "Giriş bilgileri hatalı." }, { status: 401 });
  }

  const token = createSessionToken({ id: member.id, name: member.name, role: member.role });
  const fallback = member.role === "admin" ? "/admin" : `/staff/${member.role}`;
  const next = body.next?.startsWith("/") ? body.next : fallback;
  const response = NextResponse.json({ ok: true, next, user: { id: member.id, name: member.name, role: member.role } });
  response.cookies.set(sessionCookieName, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 12
  });
  return response;
}
