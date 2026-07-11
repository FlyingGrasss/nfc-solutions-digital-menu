import { NextRequest, NextResponse } from "next/server";
import { createTableToken, tableCookieName } from "@/lib/auth";
import { getRestaurantConfig, getTableSecret } from "@/lib/store";

export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string; table: string }> }) {
  const { slug, table } = await params;
  const key = request.nextUrl.searchParams.get("k");
  const expectedKey = await getTableSecret(table, slug);
  const config = await getRestaurantConfig(slug);
  const menuUrl = new URL(`/${slug}?table=${encodeURIComponent(table)}`, request.url);
  if (!key || expectedKey !== key) return NextResponse.redirect(menuUrl);
  const response = NextResponse.redirect(menuUrl);
  response.cookies.set(tableCookieName, createTableToken(table, slug, config.restaurant.tableTokenDurationMinutes), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: config.restaurant.tableTokenDurationMinutes * 60
  });
  return response;
}
