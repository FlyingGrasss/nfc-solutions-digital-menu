import { NextRequest, NextResponse } from "next/server";
import { createOrder, listOrders } from "@/lib/store";
import type { OrderItem } from "@/lib/types";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const active = searchParams.get("active") === "1";
  const startIso = searchParams.get("startIso") ?? undefined;
  const endIso = searchParams.get("endIso") ?? undefined;
  const stationParam = searchParams.get("station");
  const station = stationParam === "kitchen" || stationParam === "bar" ? stationParam : undefined;
  const orders = await listOrders({ active, startIso, endIso, station });
  return NextResponse.json({ orders });
}

export async function POST(request: NextRequest) {
  const body = (await request.json()) as { table_no?: string; items?: OrderItem[]; note?: string };
  if (!body.table_no || !Array.isArray(body.items) || body.items.length === 0) {
    return NextResponse.json({ error: "Masa ve ürün bilgisi gerekli." }, { status: 400 });
  }
  try {
    const order = await createOrder({
      table_no: String(body.table_no),
      items: body.items,
      note: body.note
    });
    return NextResponse.json({ order }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Sipariş gönderilemedi." }, { status: 400 });
  }
}
