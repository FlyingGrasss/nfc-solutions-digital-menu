import { NextRequest, NextResponse } from "next/server";
import { listProducts, updateProductStation } from "@/lib/store";
import type { Station } from "@/lib/types";

export async function GET() {
  const products = await listProducts();
  return NextResponse.json({ products });
}

export async function PATCH(request: NextRequest) {
  const body = (await request.json()) as { id?: string; station?: Station };
  if (!body.id) {
    return NextResponse.json({ error: "Ürün gerekli." }, { status: 400 });
  }
  if (body.station !== null && body.station !== "kitchen" && body.station !== "bar") {
    return NextResponse.json({ error: "Geçersiz istasyon." }, { status: 400 });
  }
  const product = await updateProductStation(body.id, body.station);
  return NextResponse.json({ product });
}
