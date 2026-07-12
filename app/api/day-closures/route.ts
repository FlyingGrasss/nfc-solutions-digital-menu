import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "@/lib/auth";
import { closeDay, getDayClosure, reopenDay } from "@/lib/store";

export async function GET(request: NextRequest) {
  const date = new URL(request.url).searchParams.get("date");
  const restaurant = new URL(request.url).searchParams.get("restaurant");
  if (!date) {
    return NextResponse.json({ error: "Tarih gerekli." }, { status: 400 });
  }
  const closure = await getDayClosure(date, restaurant);
  return NextResponse.json({ closure });
}

export async function POST(request: NextRequest) {
  const body = (await request.json()) as { date?: string; restaurantSlug?: string | null };
  if (!body.date) {
    return NextResponse.json({ error: "Tarih gerekli." }, { status: 400 });
  }
  const session = await getServerSession();
  const closure = await closeDay(body.date, body.restaurantSlug, session?.name);
  return NextResponse.json({ closure }, { status: 201 });
}

export async function DELETE(request: NextRequest) {
  const date = new URL(request.url).searchParams.get("date");
  const restaurant = new URL(request.url).searchParams.get("restaurant");
  if (!date) {
    return NextResponse.json({ error: "Tarih gerekli." }, { status: 400 });
  }
  const session = await getServerSession();
  await reopenDay(date, restaurant, session?.name);
  return NextResponse.json({ ok: true });
}
