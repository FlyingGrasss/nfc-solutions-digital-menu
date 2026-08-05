import { NextRequest, NextResponse } from "next/server";
import { authorizeRestaurantSession, restaurantAuthResponse, roleSets } from "@/lib/auth";
import { deletePushSubscription, upsertPushSubscription } from "@/lib/store";

export async function POST(request: NextRequest) {
  const body = (await request.json()) as {
    endpoint?: string;
    keys?: { p256dh?: string; auth?: string; type?: "web" | "expo" };
    userAgent?: string | null;
    restaurantSlug?: string | null;
  };
  if (!body.endpoint || !body.keys || (body.keys.type !== "expo" && (!body.keys.p256dh || !body.keys.auth))) {
    return NextResponse.json({ error: "Geçersiz bildirim aboneliği." }, { status: 400 });
  }
  const access = await authorizeRestaurantSession(body.restaurantSlug, request, roleSets.orders);
  if (!access.ok) return restaurantAuthResponse(access);
  const subscription = await upsertPushSubscription({
    endpoint: body.endpoint,
    keys: body.keys,
    userAgent: body.userAgent ?? null,
    restaurantSlug: access.session.restaurantSlug
  });
  return NextResponse.json({ subscription }, { status: 201 });
}

export async function DELETE(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as { endpoint?: string; restaurantSlug?: string | null };
  if (!body.endpoint) return NextResponse.json({ error: "Endpoint gerekli." }, { status: 400 });
  const access = await authorizeRestaurantSession(body.restaurantSlug, request, roleSets.orders);
  if (!access.ok) return restaurantAuthResponse(access);
  await deletePushSubscription(body.endpoint, access.session.restaurantSlug);
  return NextResponse.json({ ok: true });
}
