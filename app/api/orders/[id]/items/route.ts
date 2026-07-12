import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "@/lib/auth";
import { mutateOrderItem } from "@/lib/store";
import type { ItemFlag } from "@/lib/types";

const actions = ["inc", "dec", "delete", "flag"] as const;
const flags: ItemFlag[] = ["ikram", "iptal", "zayi"];

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const body = (await request.json()) as {
    itemId?: string;
    action?: (typeof actions)[number];
    flag?: ItemFlag | null;
  };

  if (!body.itemId || !body.action || !actions.includes(body.action)) {
    return NextResponse.json({ error: "Ürün ve işlem bilgisi gerekli." }, { status: 400 });
  }
  if (body.action === "flag" && body.flag !== null && body.flag !== undefined && !flags.includes(body.flag)) {
    return NextResponse.json({ error: "Geçersiz ürün işareti." }, { status: 400 });
  }

  try {
    const session = await getServerSession();
    const order = await mutateOrderItem(id, body.itemId, body.action, body.flag, session?.name);
    return NextResponse.json({ order });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "İşlem başarısız." }, { status: 404 });
  }
}
