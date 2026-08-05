import { NextRequest, NextResponse } from "next/server";
import { authorizeRestaurantSession, restaurantAuthResponse, roleSets } from "@/lib/auth";
import { createTableGroup, deleteTableGroup, listTableGroups } from "@/lib/store";

export async function GET(request: NextRequest) {
  const access = await authorizeRestaurantSession(new URL(request.url).searchParams.get("restaurant"), request, roleSets.orders);
  if (!access.ok) return restaurantAuthResponse(access);
  const groups = await listTableGroups(access.session.restaurantSlug);
  return NextResponse.json({ groups });
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { member_tables?: string[]; restaurantSlug?: string | null };
    if (!Array.isArray(body.member_tables) || body.member_tables.length < 2) {
      return NextResponse.json({ error: "En az iki masa seçilmeli." }, { status: 400 });
    }
    const access = await authorizeRestaurantSession(body.restaurantSlug, request, roleSets.operations);
    if (!access.ok) return restaurantAuthResponse(access);
    const group = await createTableGroup(body.member_tables, access.session.restaurantSlug);
    return NextResponse.json({ group }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Masalar birleştirilemedi." }, { status: 400 });
  }
}

export async function DELETE(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  const restaurant = searchParams.get("restaurant");
  if (!id) return NextResponse.json({ error: "Grup gerekli." }, { status: 400 });
  const access = await authorizeRestaurantSession(restaurant, request, roleSets.operations);
  if (!access.ok) return restaurantAuthResponse(access);
  const group = await deleteTableGroup(id, access.session.restaurantSlug);
  return NextResponse.json({ group });
}
