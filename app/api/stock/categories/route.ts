import { NextRequest, NextResponse } from "next/server";
import { createStockCategory, listStockCategories } from "@/lib/store";
import { authorizeRestaurantSession, restaurantAuthResponse, roleSets } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const restaurant = new URL(request.url).searchParams.get("restaurant");
  const access = await authorizeRestaurantSession(restaurant, request, roleSets.stock);
  if (!access.ok) return restaurantAuthResponse(access);
  return NextResponse.json({ categories: await listStockCategories(access.session.restaurantSlug) });
}

export async function POST(request: NextRequest) {
  const body = (await request.json()) as { name?: string; restaurantSlug?: string | null };
  if (!body.name?.trim()) return NextResponse.json({ error: "Stok kategori adı gerekli." }, { status: 400 });
  const access = await authorizeRestaurantSession(body.restaurantSlug, request, roleSets.stock);
  if (!access.ok) return restaurantAuthResponse(access);
  try {
    const category = await createStockCategory(body.name, access.session.restaurantSlug);
    return NextResponse.json({ category }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Stok kategorisi oluşturulamadı." }, { status: 400 });
  }
}
