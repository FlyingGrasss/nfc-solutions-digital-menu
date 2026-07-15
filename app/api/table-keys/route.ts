import { NextRequest, NextResponse } from "next/server";
import { authorizeRestaurantSession, restaurantAuthResponse } from "@/lib/auth";
import { listTableKeys, updateTableKeys } from "@/lib/store";

export async function GET(request: NextRequest) {
  const restaurant = new URL(request.url).searchParams.get("restaurant");
  return NextResponse.json({ keys: await listTableKeys(restaurant) });
}

export async function PATCH(request: NextRequest) {
  const body = (await request.json()) as { restaurantSlug?: string | null; keys?: Record<string, string> };
  const access = await authorizeRestaurantSession(body.restaurantSlug, request);
  if (!access.ok) return restaurantAuthResponse(access);
  if (!body.keys || typeof body.keys !== "object") return NextResponse.json({ error: "Masa anahtarları gerekli." }, { status: 400 });
  const keys = Object.fromEntries(Object.entries(body.keys).map(([table, key]) => [table.trim(), String(key).trim()]).filter(([table, key]) => table && key));
  return NextResponse.json({ keys: await updateTableKeys(keys, access.session.restaurantSlug) });
}
