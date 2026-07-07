import { NextRequest, NextResponse } from "next/server";
import { deleteProduct, listProducts, patchProductAvailability, updateProductStation, upsertProduct } from "@/lib/store";
import type { Product, Station, StockState } from "@/lib/types";
import { productKey } from "@/lib/utils";

const stockStates: Array<StockState | null> = ["in_stock", "low", "out", null];

export async function GET() {
  const products = await listProducts();
  return NextResponse.json({ products });
}

export async function POST(request: NextRequest) {
  const body = (await request.json()) as Partial<Product>;
  const product = normalizeProductBody(body);
  if (!product.ok) return NextResponse.json({ error: product.error }, { status: 400 });
  const row = await upsertProduct(product.value);
  return NextResponse.json({ product: row }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const body = (await request.json()) as Partial<Product> & { station?: Station; stockState?: StockState | null };
  if (!body.id) {
    return NextResponse.json({ error: "Ürün gerekli." }, { status: 400 });
  }
  if (body.station !== undefined && body.station !== null && body.station !== "kitchen" && body.station !== "bar") {
    return NextResponse.json({ error: "Geçersiz istasyon." }, { status: 400 });
  }
  if (body.stockState !== undefined && !stockStates.includes(body.stockState)) {
    return NextResponse.json({ error: "Geçersiz stok durumu." }, { status: 400 });
  }

  if (body.category || body.description !== undefined || body.price !== undefined || body.image || body.subcategory !== undefined) {
    const product = normalizeProductBody(body);
    if (!product.ok) return NextResponse.json({ error: product.error }, { status: 400 });
    const row = await upsertProduct(product.value);
    return NextResponse.json({ product: row });
  }

  let product = body.station !== undefined ? await updateProductStation(body.id, body.station) : null;
  if (body.stockState !== undefined && body.name) {
    await patchProductAvailability(productKey(body.name), { stock_state: body.stockState });
  }
  if (!product) {
    const products = await listProducts();
    product = products.find((row: Product) => row.id === body.id) ?? null;
  }
  return NextResponse.json({ product });
}

export async function DELETE(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Ürün gerekli." }, { status: 400 });
  const product = await deleteProduct(id);
  return NextResponse.json({ product });
}

function normalizeProductBody(body: Partial<Product>): { ok: true; value: Product } | { ok: false; error: string } {
  const name = body.name?.trim();
  const category = body.category?.trim();
  const image = body.image?.trim();
  const price = Number(body.price);
  const id = body.id?.trim() || (name ? productKey(name) : "");
  if (!id || !name || !category || !image) return { ok: false, error: "Ad, kategori ve görsel gerekli." };
  if (!Number.isFinite(price) || price < 0) return { ok: false, error: "Geçerli fiyat gerekli." };
  const station = body.station === "kitchen" || body.station === "bar" ? body.station : null;
  return {
    ok: true,
    value: {
      id,
      name,
      category,
      description: body.description?.trim() ?? "",
      price,
      image,
      station,
      subcategory: body.subcategory?.trim() || undefined,
      options: body.options,
      stockState: body.stockState ?? null,
      availability: null
    }
  };
}
