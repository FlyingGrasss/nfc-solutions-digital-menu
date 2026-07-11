import { NextRequest, NextResponse } from "next/server";
import { createOrder, listOrders } from "@/lib/store";
import type { OrderItem } from "@/lib/types";
import { tableCookieName, verifyTableToken, getServerSession } from "@/lib/auth";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const active = searchParams.get("active") === "1";
  const table_no = searchParams.get("table_no") ?? undefined;
  
  if (table_no) {
    const session = await getServerSession();
    if (!session) {
      const token = request.cookies.get(tableCookieName)?.value;
      const verifiedTable = verifyTableToken(token);
      if (verifiedTable !== table_no) {
        return NextResponse.json({ orders: [] });
      }
    }
  }

  const startIso = searchParams.get("startIso") ?? undefined;
  const endIso = searchParams.get("endIso") ?? undefined;
  const restaurantSlug = searchParams.get("restaurant");
  const stationParam = searchParams.get("station");
  const station = stationParam === "kitchen" || stationParam === "bar" ? stationParam : undefined;
  const orders = await listOrders({ active, table_no, startIso, endIso, station, restaurantSlug });
  return NextResponse.json({ orders });
}

export async function POST(request: NextRequest) {
  const body = (await request.json()) as { table_no?: string; items?: OrderItem[]; note?: string; restaurantSlug?: string | null };
  if (!body.table_no || !Array.isArray(body.items) || body.items.length === 0) {
    return NextResponse.json({ error: "Masa ve ürün bilgisi gerekli." }, { status: 400 });
  }

  // Verify the table token (cookie) to ensure they actually scanned the QR code
  const token = request.cookies.get(tableCookieName)?.value;
  const verifiedTable = verifyTableToken(token);
  if (verifiedTable !== String(body.table_no)) {
    return NextResponse.json({ error: "Sipariş yetkiniz yok. Lütfen masadaki QR kodu okutun." }, { status: 401 });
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
