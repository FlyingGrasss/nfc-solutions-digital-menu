import { NextRequest, NextResponse } from "next/server";
import { authorizeRestaurantSession, restaurantAuthResponse, roleSets } from "@/lib/auth";
import { clearProductAvailability, listProductAvailability, patchProductAvailability } from "@/lib/store";
import type { AvailabilityMode, StockState } from "@/lib/types";

const stockStates: Array<StockState | null> = ["in_stock", "low", "out", null];
const modes: AvailabilityMode[] = ["today", "forever", "until", null];

export async function GET(request: NextRequest) {
  const restaurant = new URL(request.url).searchParams.get("restaurant");
  const availability = await listProductAvailability(restaurant);
  return NextResponse.json({ availability });
}

export async function PATCH(request: NextRequest) {
  const body = (await request.json()) as {
    product_key?: string;
    disabled?: boolean;
    disabled_mode?: AvailabilityMode;
    disabled_until?: string | null;
    stock_state?: StockState | null;
    restaurantSlug?: string | null;
  };
  if (!body.product_key) return NextResponse.json({ error: "Ürün anahtarı gerekli." }, { status: 400 });
  if (body.stock_state !== undefined && !stockStates.includes(body.stock_state)) {
    return NextResponse.json({ error: "Geçersiz stok durumu." }, { status: 400 });
  }
  if (body.disabled_mode !== undefined && !modes.includes(body.disabled_mode)) {
    return NextResponse.json({ error: "Geçersiz kapanma türü." }, { status: 400 });
  }
  const access = await authorizeRestaurantSession(body.restaurantSlug, request, roleSets.admin);
  if (!access.ok) return restaurantAuthResponse(access);
  const availability = await patchProductAvailability(body.product_key, {
    disabled: body.disabled,
    disabled_mode: body.disabled_mode,
    disabled_until: body.disabled_until,
    stock_state: body.stock_state
  }, access.session.restaurantSlug, access.session.name);
  return NextResponse.json({ availability });
}

export async function DELETE(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const productKey = searchParams.get("product_key");
  const restaurant = searchParams.get("restaurant");
  if (!productKey) return NextResponse.json({ error: "Ürün anahtarı gerekli." }, { status: 400 });
  const access = await authorizeRestaurantSession(restaurant, request, roleSets.admin);
  if (!access.ok) return restaurantAuthResponse(access);
  await clearProductAvailability(productKey, access.session.restaurantSlug, access.session.name);
  return NextResponse.json({ ok: true });
}
