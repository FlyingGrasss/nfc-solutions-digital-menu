import { NextRequest, NextResponse } from "next/server";
import { authorizeRestaurantSession, restaurantAuthResponse, roleSets } from "@/lib/auth";
import { getSettings, updateSettings } from "@/lib/store";

export async function GET(request: NextRequest) {
  const restaurant = new URL(request.url).searchParams.get("restaurant");
  const access = await authorizeRestaurantSession(restaurant, request);
  if (!access.ok) return restaurantAuthResponse(access);
  const settings = await getSettings(access.session.restaurantSlug);
  return NextResponse.json({ settings });
}

export async function PATCH(request: NextRequest) {
  const body = (await request.json()) as { total_tables?: number; restaurantSlug?: string | null };
  const access = await authorizeRestaurantSession(body.restaurantSlug, request, roleSets.admin);
  if (!access.ok) return restaurantAuthResponse(access);
  const total = Number(body.total_tables);
  if (!Number.isInteger(total) || total < 1 || total > 200) {
    return NextResponse.json({ error: "Masa sayısı 1-200 arasında olmalı." }, { status: 400 });
  }
  const settings = await updateSettings(total, access.session.restaurantSlug);
  return NextResponse.json({ settings });
}
