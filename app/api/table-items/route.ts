import { NextRequest, NextResponse } from "next/server";
import { authorizeRestaurantSession, restaurantAuthResponse, roleSets } from "@/lib/auth";
import { addOrderItemsForTable, getDayClosure } from "@/lib/store";
import type { OrderItem } from "@/lib/types";
import { todayRangeIstanbul } from "@/lib/utils";

export async function POST(request: NextRequest) {
  const body = (await request.json()) as { table_no?: string; items?: OrderItem[]; restaurantSlug?: string | null };
  if (!body.table_no || !Array.isArray(body.items) || body.items.length === 0) {
    return NextResponse.json({ error: "Masa ve ürün bilgisi gerekli." }, { status: 400 });
  }

  try {
    const access = await authorizeRestaurantSession(body.restaurantSlug, request, roleSets.operations);
    if (!access.ok) return restaurantAuthResponse(access);
    if (await getDayClosure(todayRangeIstanbul().date, access.session.restaurantSlug)) {
      return NextResponse.json({ error: "Kasa kapalı. Yeni gün açılana kadar sipariş alınamaz." }, { status: 409 });
    }
    const order = await addOrderItemsForTable({
      table_no: String(body.table_no),
      items: body.items,
      restaurantSlug: access.session.restaurantSlug,
      staffName: access.session.name
    });
    return NextResponse.json({ order }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Servis eklenemedi." }, { status: 400 });
  }
}
