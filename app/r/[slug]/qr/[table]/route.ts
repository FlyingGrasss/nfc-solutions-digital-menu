import { NextRequest, NextResponse } from "next/server";
import { createTableToken, tableCookieName } from "@/lib/auth";
import { getTableSecret } from "@/lib/store";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string; table: string }> }
) {
  const { slug, table } = await params;
  const key = request.nextUrl.searchParams.get("k");
  const expectedKey = await getTableSecret(table, slug);
  const menuUrl = new URL(`/r/${slug}?table=${encodeURIComponent(table)}`, request.url);

  if (!key || expectedKey !== key) {
    return NextResponse.redirect(menuUrl);
  }

  const response = NextResponse.redirect(menuUrl);
  response.cookies.set(tableCookieName, createTableToken(table), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 3
  });
  return response;
}
