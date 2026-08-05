import { NextRequest, NextResponse } from "next/server";
import { authorizeRestaurantSession, restaurantAuthResponse, roleSets } from "@/lib/auth";
import { moveTableOrders } from "@/lib/store";

export async function POST(request: NextRequest) {
  const body = (await request.json()) as {
    from_table_no?: string;
    to_table_no?: string;
    restaurantSlug?: string | null;
  };
  if (!body.from_table_no?.trim() || !body.to_table_no?.trim()) {
    return NextResponse.json({ error: "Kaynak ve hedef masa gerekli." }, { status: 400 });
  }
  const access = await authorizeRestaurantSession(body.restaurantSlug, request, roleSets.operations);
  if (!access.ok) return restaurantAuthResponse(access);
  try {
    await moveTableOrders({
      from_table_no: body.from_table_no,
      to_table_no: body.to_table_no,
      restaurantSlug: access.session.restaurantSlug
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Masa taşınamadı." }, { status: 400 });
  }
}
