import { NextRequest, NextResponse } from "next/server";
import { authorizeRestaurantSession, restaurantAuthResponse, roleSets } from "@/lib/auth";
import { deleteProduct, listProducts, patchProductAvailability, updateProductStation, upsertProduct } from "@/lib/store";
import type { Product, Station, StockState } from "@/lib/types";
import { productKey } from "@/lib/utils";

const stockStates: Array<StockState | null> = ["in_stock", "low", "out", null];

export async function GET(request: NextRequest) {
  const restaurant = new URL(request.url).searchParams.get("restaurant");
  const products = await listProducts(restaurant);
  return NextResponse.json({ products });
}

export async function POST(request: NextRequest) {
  const body = (await request.json()) as Partial<Product> & { restaurantSlug?: string | null };
  const access = await authorizeRestaurantSession(body.restaurantSlug, request, roleSets.admin);
  if (!access.ok) return restaurantAuthResponse(access);
  const product = normalizeProductBody(body);
  if (!product.ok) return NextResponse.json({ error: product.error }, { status: 400 });
  const row = await upsertProduct(product.value, access.session.restaurantSlug);
  return NextResponse.json({ product: row }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const body = (await request.json()) as Partial<Product> & { station?: Station; stockState?: StockState | null; restaurantSlug?: string | null };
  const access = await authorizeRestaurantSession(body.restaurantSlug, request, roleSets.admin);
  if (!access.ok) return restaurantAuthResponse(access);
  if (!body.id) {
    return NextResponse.json({ error: "Ürün gerekli." }, { status: 400 });
  }
  if (body.station !== undefined && body.station !== null && body.station !== "kitchen" && body.station !== "bar") {
    return NextResponse.json({ error: "Geçersiz istasyon." }, { status: 400 });
  }
  if (body.stockState !== undefined && !stockStates.includes(body.stockState)) {
    return NextResponse.json({ error: "Geçersiz stok durumu." }, { status: 400 });
  }

  if (body.category || body.description !== undefined || body.price !== undefined || body.image || body.subcategory !== undefined || body.nutrition !== undefined) {
    const product = normalizeProductBody(body);
    if (!product.ok) return NextResponse.json({ error: product.error }, { status: 400 });
    const row = await upsertProduct(product.value, access.session.restaurantSlug);
    return NextResponse.json({ product: row });
  }

  let product = body.station !== undefined ? await updateProductStation(body.id, body.station, access.session.restaurantSlug) : null;
  if (body.stockState !== undefined && body.name) {
    await patchProductAvailability(productKey(body.name), { stock_state: body.stockState }, access.session.restaurantSlug, access.session.name);
  }
  if (!product) {
    const products = await listProducts(access.session.restaurantSlug);
    product = products.find((row: Product) => row.id === body.id) ?? null;
  }
  return NextResponse.json({ product });
}

export async function DELETE(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Ürün gerekli." }, { status: 400 });
  const access = await authorizeRestaurantSession(searchParams.get("restaurant"), request, roleSets.admin);
  if (!access.ok) return restaurantAuthResponse(access);
  const product = await deleteProduct(id, access.session.restaurantSlug);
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
  const nutrition = normalizeNutrition(body.nutrition);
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
      nutrition,
      options: body.options,
      stockState: body.stockState ?? null,
      availability: null
    }
  };
}

function normalizeNutrition(value: Partial<Product["nutrition"]> | undefined): Product["nutrition"] {
  const numberValue = (input: unknown) => {
    const parsed = Number(input);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  };
  return {
    calories: Math.round(numberValue(value?.calories)),
    protein: numberValue(value?.protein),
    fat: numberValue(value?.fat),
    carbohydrates: numberValue(value?.carbohydrates),
    fiber: numberValue(value?.fiber)
  };
}
