import { NextRequest, NextResponse } from "next/server";
import { authorizeRestaurantSession, restaurantAuthResponse, roleSets } from "@/lib/auth";
import { listTableKeys, updateTableKeys } from "@/lib/store";

export async function GET(request: NextRequest) {
  const restaurant = new URL(request.url).searchParams.get("restaurant");
  const access = await authorizeRestaurantSession(restaurant, request, roleSets.admin);
  if (!access.ok) return restaurantAuthResponse(access);
  return NextResponse.json({ keys: await listTableKeys(access.session.restaurantSlug) });
}

export async function PATCH(request: NextRequest) {
  const body = (await request.json()) as { restaurantSlug?: string | null; keys?: Record<string, string> };
  const access = await authorizeRestaurantSession(body.restaurantSlug, request, roleSets.admin);
  if (!access.ok) return restaurantAuthResponse(access);
  if (!body.keys || typeof body.keys !== "object") return NextResponse.json({ error: "Masa anahtarları gerekli." }, { status: 400 });
  const keys = Object.fromEntries(Object.entries(body.keys).map(([table, key]) => [table.trim(), String(key).trim()]).filter(([table, key]) => table && key));
  return NextResponse.json({ keys: await updateTableKeys(keys, access.session.restaurantSlug) });
}
