import { NextRequest, NextResponse } from "next/server";
import { recordPayment, updateOrderStatus } from "@/lib/store";
import type { OrderStatus, PaymentType } from "@/lib/types";

const statuses: OrderStatus[] = ["new", "approved", "paid", "completed", "cancelled"];

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const body = (await request.json()) as {
    status?: OrderStatus;
    payment?: { type: PaymentType; amount: number };
  };

  try {
    if (body.payment) {
      const type = body.payment.type;
      if (type !== "cash" && type !== "card") {
        return NextResponse.json({ error: "Geçersiz ödeme tipi." }, { status: 400 });
      }
      const amount = Number(body.payment.amount);
      if (!Number.isFinite(amount) || amount <= 0) {
        return NextResponse.json({ error: "Geçerli ödeme tutarı gerekli." }, { status: 400 });
      }
      const order = await recordPayment(id, type, amount);
      return NextResponse.json({ order });
    }

    if (!body.status || !statuses.includes(body.status)) {
      return NextResponse.json({ error: "Geçerli durum gerekli." }, { status: 400 });
    }
    const order = await updateOrderStatus(id, body.status);
    return NextResponse.json({ order });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "İşlem başarısız." }, { status: 404 });
  }
}
