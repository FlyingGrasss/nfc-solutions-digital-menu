import { NextRequest, NextResponse } from "next/server";
import { tableCookieName, verifyTableToken } from "@/lib/auth";
import { getRestaurantConfig } from "@/lib/store";

export async function GET(request: NextRequest) {
  const params = new URL(request.url).searchParams;
  const table = params.get("table")?.trim();
  const restaurant = params.get("restaurant")?.trim();
  if (!table) return NextResponse.json({ authorized: false }, { status: 400 });
  const config = await getRestaurantConfig(restaurant);
  if (!config.restaurant.secureOrdering) return NextResponse.json({ authorized: true });
  const verifiedTable = verifyTableToken(request.cookies.get(tableCookieName)?.value, restaurant);
  return NextResponse.json({ authorized: verifiedTable === table });
}
