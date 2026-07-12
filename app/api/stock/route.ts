import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "@/lib/auth";
import { deleteStockItem, listStockItems, upsertStockItem } from "@/lib/store";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest) {
  const restaurant = new URL(request.url).searchParams.get("restaurant");
  return NextResponse.json({ stockItems: await listStockItems(restaurant) });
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
    unit?: string;
    quantity?: number;
    minimum_quantity?: number;
    restaurantSlug?: string | null;
  };
  const quantity = Number(body.quantity);
  const minimum_quantity = Number(body.minimum_quantity ?? 0);
  if (!body.name?.trim() || !Number.isFinite(quantity) || quantity < 0 || !Number.isFinite(minimum_quantity) || minimum_quantity < 0) {
    return NextResponse.json({ error: "Malzeme adı ve geçerli miktarlar gerekli." }, { status: 400 });
  }
  const session = await getServerSession();
  try {
    const stockItem = await upsertStockItem({
      id: body.id,
      name: body.name,
      unit: body.unit ?? "adet",
      quantity,
      minimum_quantity,
      restaurantSlug: body.restaurantSlug
    }, session?.name);
    return NextResponse.json({ stockItem });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Stok malzemesi kaydedilemedi." }, { status: 400 });
  }
}

export async function DELETE(request: NextRequest) {
  const params = new URL(request.url).searchParams;
  const id = params.get("id");
  if (!id) return NextResponse.json({ error: "Stok malzemesi gerekli." }, { status: 400 });
  const session = await getServerSession();
  try {
    await deleteStockItem(id, params.get("restaurant"), session?.name);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Stok malzemesi silinemedi." }, { status: 400 });
  }
}
