import { NextRequest, NextResponse } from "next/server";
import { authorizeRestaurantSession, restaurantAuthResponse, roleSets } from "@/lib/auth";
import { deleteStockItem, listStockItems, upsertStockItem } from "@/lib/store";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest) {
  const restaurant = new URL(request.url).searchParams.get("restaurant");
  const access = await authorizeRestaurantSession(restaurant, request, roleSets.stock);
  if (!access.ok) return restaurantAuthResponse(access);
  return NextResponse.json({ stockItems: await listStockItems(access.session.restaurantSlug) });
}

export async function POST(request: NextRequest) {
  return save(request);
}

export async function PATCH(request: NextRequest) {
  return save(request);
}

async function save(request: NextRequest) {
  const body = (await request.json()) as {
    id?: string;
    name?: string;
    category?: string;
    unit?: string;
    quantity?: number;
    order_quantity?: number;
    minimum_quantity?: number;
    restaurantSlug?: string | null;
  };
  const quantity = Number(body.quantity);
  const order_quantity = Number(body.order_quantity ?? 0);
  const minimum_quantity = Number(body.minimum_quantity ?? 0);
  if (!body.name?.trim() || !Number.isFinite(quantity) || quantity < 0 || !Number.isFinite(order_quantity) || order_quantity < 0 || !Number.isFinite(minimum_quantity) || minimum_quantity < 0) {
    return NextResponse.json({ error: "Malzeme adı ve geçerli miktarlar gerekli." }, { status: 400 });
  }
  const access = await authorizeRestaurantSession(body.restaurantSlug, request, roleSets.stock);
  if (!access.ok) return restaurantAuthResponse(access);
  try {
    const stockItem = await upsertStockItem({
      id: body.id,
      name: body.name,
      category: body.category,
      unit: body.unit ?? "adet",
      quantity,
      order_quantity,
      minimum_quantity,
      restaurantSlug: access.session.restaurantSlug
    }, access.session.name);
    return NextResponse.json({ stockItem });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Stok malzemesi kaydedilemedi." }, { status: 400 });
  }
}

export async function DELETE(request: NextRequest) {
  const params = new URL(request.url).searchParams;
  const id = params.get("id");
  if (!id) return NextResponse.json({ error: "Stok malzemesi gerekli." }, { status: 400 });
  const access = await authorizeRestaurantSession(params.get("restaurant"), request, roleSets.stock);
  if (!access.ok) return restaurantAuthResponse(access);
  try {
    await deleteStockItem(id, access.session.restaurantSlug, access.session.name);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Stok malzemesi silinemedi." }, { status: 400 });
  }
}
