import { NextRequest, NextResponse } from "next/server";
import { createOrder, getDayClosure, getRestaurantConfig, listOrders } from "@/lib/store";
import type { OrderItem } from "@/lib/types";
import { authorizeRestaurantSession, restaurantAuthResponse, roleSets, tableCookieName, verifyTableToken, getServerSession } from "@/lib/auth";
import { todayRangeIstanbul } from "@/lib/utils";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const active = searchParams.get("active") === "1";
  const table_no = searchParams.get("table_no") ?? undefined;
  
  const restaurantSlug = searchParams.get("restaurant");
  const stationParam = searchParams.get("station");
  const station = stationParam === "kitchen" || stationParam === "bar" ? stationParam : undefined;
  if (table_no) {
    const session = await getServerSession(request);
    if (session) {
      const access = await authorizeRestaurantSession(restaurantSlug, request, roleSets.operations);
      if (!access.ok) return restaurantAuthResponse(access);
    }
    const config = await getRestaurantConfig(restaurantSlug);
    if (!session && config.restaurant.secureOrdering) {
      const token = request.cookies.get(tableCookieName)?.value;
      const verifiedTable = verifyTableToken(token, restaurantSlug);
      if (verifiedTable !== table_no) {
        return NextResponse.json({ orders: [] });
      }
    }
  } else {
    const allowedRoles = station === "kitchen"
      ? ["admin", "mutfak"] as const
      : station === "bar"
        ? ["admin", "bar"] as const
        : roleSets.operations;
    const access = await authorizeRestaurantSession(restaurantSlug, request, allowedRoles);
    if (!access.ok) return restaurantAuthResponse(access);
  }

  const startIso = searchParams.get("startIso") ?? undefined;
  const endIso = searchParams.get("endIso") ?? undefined;
  const orders = await listOrders({ active, table_no, startIso, endIso, station, restaurantSlug });
  return NextResponse.json({ orders });
}

export async function POST(request: NextRequest) {
  const body = (await request.json()) as { table_no?: string; items?: OrderItem[]; note?: string; restaurantSlug?: string | null };
  if (!body.table_no || !Array.isArray(body.items) || body.items.length === 0) {
    return NextResponse.json({ error: "Masa ve ürün bilgisi gerekli." }, { status: 400 });
  }

  const config = await getRestaurantConfig(body.restaurantSlug);
  if (await getDayClosure(todayRangeIstanbul().date, body.restaurantSlug)) {
    return NextResponse.json({ error: "Kasa kapalı. Yeni gün açılana kadar sipariş alınamaz." }, { status: 409 });
  }
  if (!config.restaurant.orderingEnabled) {
    return NextResponse.json({ error: "Masada sipariş şu anda kapalı." }, { status: 403 });
  }

  const token = request.cookies.get(tableCookieName)?.value;
  const verifiedTable = config.restaurant.secureOrdering ? verifyTableToken(token, body.restaurantSlug) : String(body.table_no);
  if (verifiedTable !== String(body.table_no)) {
      return NextResponse.json({ error: "Bu masa için QR/NFC doğrulaması yok. Lütfen doğru masanın QR kodunu tekrar okutun." }, { status: 401 });
  }
  try {
    const order = await createOrder({
      table_no: String(body.table_no),
      items: body.items,
      note: body.note,
      restaurantSlug: body.restaurantSlug
    });
    return NextResponse.json({ order }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Sipariş gönderilemedi." }, { status: 400 });
  }
}
