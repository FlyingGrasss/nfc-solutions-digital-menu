import { NextRequest, NextResponse } from "next/server";
import { authorizeRestaurantSession, restaurantAuthResponse, roleSets } from "@/lib/auth";
import { listLogs } from "@/lib/store";

export async function GET(request: NextRequest) {
  const access = await authorizeRestaurantSession(new URL(request.url).searchParams.get("restaurant"), request, roleSets.admin);
  if (!access.ok) return restaurantAuthResponse(access);
  const logs = await listLogs(access.session.restaurantSlug);
  return NextResponse.json({ logs });
}
