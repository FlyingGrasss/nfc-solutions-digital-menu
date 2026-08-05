import { NextRequest, NextResponse } from "next/server";
import { authorizeRestaurantSession, restaurantAuthResponse, roleSets } from "@/lib/auth";
import { closeDay, getDayClosure, reopenDay } from "@/lib/store";

export async function GET(request: NextRequest) {
  const date = new URL(request.url).searchParams.get("date");
  const restaurant = new URL(request.url).searchParams.get("restaurant");
  if (!date) {
    return NextResponse.json({ error: "Tarih gerekli." }, { status: 400 });
  }
  const access = await authorizeRestaurantSession(restaurant, request, roleSets.reports);
  if (!access.ok) return restaurantAuthResponse(access);
  const closure = await getDayClosure(date, access.session.restaurantSlug);
  return NextResponse.json({ closure });
}

export async function POST(request: NextRequest) {
  const body = (await request.json()) as { date?: string; restaurantSlug?: string | null };
  if (!body.date) {
    return NextResponse.json({ error: "Tarih gerekli." }, { status: 400 });
  }
  const access = await authorizeRestaurantSession(body.restaurantSlug, request, roleSets.closeDay);
  if (!access.ok) return restaurantAuthResponse(access);
  const closure = await closeDay(body.date, access.session.restaurantSlug, access.session.name);
  return NextResponse.json({ closure }, { status: 201 });
}

export async function DELETE(request: NextRequest) {
  const date = new URL(request.url).searchParams.get("date");
  const restaurant = new URL(request.url).searchParams.get("restaurant");
  if (!date) {
    return NextResponse.json({ error: "Tarih gerekli." }, { status: 400 });
  }
  const access = await authorizeRestaurantSession(restaurant, request, roleSets.closeDay);
  if (!access.ok) return restaurantAuthResponse(access);
  await reopenDay(date, access.session.restaurantSlug, access.session.name);
  return NextResponse.json({ ok: true });
}
