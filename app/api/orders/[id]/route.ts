import { NextRequest, NextResponse } from "next/server";
import { authorizeRestaurantSession, restaurantAuthResponse, roleSets } from "@/lib/auth";
import { cancelPendingOrderChanges, recordPayment, reverseLastPayment, updateOrderNote, updateOrderStatus } from "@/lib/store";
import type { OrderStatus, PaymentType } from "@/lib/types";

const statuses: OrderStatus[] = ["new", "approved", "ready", "served", "paid", "completed", "cancelled"];

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const body = (await request.json()) as {
    status?: OrderStatus;
    payment?: { type: PaymentType; amount: number };
    undoPayment?: boolean;
    cancelPending?: boolean;
    note?: string | null;
  };

  try {
    const access = await authorizeRestaurantSession(undefined, request, roleSets.orders);
    if (!access.ok) return restaurantAuthResponse(access);
    const session = access.session;

    if (body.undoPayment) {
      const order = await reverseLastPayment(id, session.name, session.restaurantSlug);
      return NextResponse.json({ order });
    }

    if (body.cancelPending) {
      const order = await cancelPendingOrderChanges(id, session.name, session.restaurantSlug);
      return NextResponse.json({ order });
    }

    if (body.payment) {
      const type = body.payment.type;
      if (type !== "cash" && type !== "card") {
        return NextResponse.json({ error: "Geçersiz ödeme tipi." }, { status: 400 });
      }
      const amount = Number(body.payment.amount);
      if (!Number.isFinite(amount) || amount <= 0) {
        return NextResponse.json({ error: "Geçerli ödeme tutarı gerekli." }, { status: 400 });
      }
      const order = await recordPayment(id, type, amount, session.name, session.restaurantSlug);
      return NextResponse.json({ order });
    }

    if (body.note !== undefined) {
      const order = await updateOrderNote(id, body.note, session.name, session.restaurantSlug);
      return NextResponse.json({ order });
    }

    if (!body.status || !statuses.includes(body.status)) {
      return NextResponse.json({ error: "Geçerli durum gerekli." }, { status: 400 });
    }
    const order = await updateOrderStatus(id, body.status, session.name, session.restaurantSlug);
    return NextResponse.json({ order });
  } catch (error) {
    const message = error instanceof Error ? error.message : "İşlem başarısız.";
    const status = /bulunamadı|bulunamadi/i.test(message) ? 404 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
