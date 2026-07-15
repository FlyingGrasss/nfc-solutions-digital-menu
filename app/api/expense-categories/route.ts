import { NextRequest, NextResponse } from "next/server";
import { createExpenseCategory, listExpenseCategories } from "@/lib/store";
import { authorizeRestaurantSession, restaurantAuthResponse } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const restaurant = new URL(request.url).searchParams.get("restaurant");
  return NextResponse.json({ categories: await listExpenseCategories(restaurant) });
}

export async function POST(request: NextRequest) {
  const body = (await request.json()) as { name?: string; restaurantSlug?: string | null };
  if (!body.name?.trim()) return NextResponse.json({ error: "Harcama kategori adı gerekli." }, { status: 400 });
  const access = await authorizeRestaurantSession(body.restaurantSlug, request);
  if (!access.ok) return restaurantAuthResponse(access);
  try {
    const category = await createExpenseCategory(body.name, access.session.restaurantSlug);
    return NextResponse.json({ category }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Harcama kategorisi oluşturulamadı." }, { status: 400 });
  }
}
