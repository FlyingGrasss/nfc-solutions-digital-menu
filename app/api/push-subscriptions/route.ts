import { NextRequest, NextResponse } from "next/server";
import { deletePushSubscription, upsertPushSubscription } from "@/lib/store";

export async function POST(request: NextRequest) {
  const body = (await request.json()) as {
    endpoint?: string;
    keys?: { p256dh?: string; auth?: string };
    userAgent?: string | null;
  };
  if (!body.endpoint || !body.keys?.p256dh || !body.keys?.auth) {
    return NextResponse.json({ error: "Geçersiz bildirim aboneliği." }, { status: 400 });
  }
  const subscription = await upsertPushSubscription({
    endpoint: body.endpoint,
    keys: { p256dh: body.keys.p256dh, auth: body.keys.auth },
    userAgent: body.userAgent ?? null
  });
  return NextResponse.json({ subscription }, { status: 201 });
}

export async function DELETE(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as { endpoint?: string };
  if (!body.endpoint) return NextResponse.json({ error: "Endpoint gerekli." }, { status: 400 });
  await deletePushSubscription(body.endpoint);
  return NextResponse.json({ ok: true });
}
