import { NextRequest, NextResponse } from "next/server";
import { addOrderItemsForTable } from "@/lib/store";
import type { OrderItem } from "@/lib/types";

export async function POST(request: NextRequest) {
  const body = (await request.json()) as { table_no?: string; items?: OrderItem[] };
  if (!body.table_no || !Array.isArray(body.items) || body.items.length === 0) {
    return NextResponse.json({ error: "Masa ve ürün bilgisi gerekli." }, { status: 400 });
  }

  try {
    const order = await addOrderItemsForTable({
      table_no: String(body.table_no),
      items: body.items
    });
    return NextResponse.json({ order }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Servis eklenemedi." }, { status: 400 });
  }
}
