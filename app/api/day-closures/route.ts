import { NextRequest, NextResponse } from "next/server";
import { closeDay, getDayClosure, reopenDay } from "@/lib/store";

export async function GET(request: NextRequest) {
  const date = new URL(request.url).searchParams.get("date");
  if (!date) {
    return NextResponse.json({ error: "Tarih gerekli." }, { status: 400 });
  }
  const closure = await getDayClosure(date);
  return NextResponse.json({ closure });
}

export async function POST(request: NextRequest) {
  const body = (await request.json()) as { date?: string };
  if (!body.date) {
    return NextResponse.json({ error: "Tarih gerekli." }, { status: 400 });
  }
  const closure = await closeDay(body.date);
  return NextResponse.json({ closure }, { status: 201 });
}

export async function DELETE(request: NextRequest) {
  const date = new URL(request.url).searchParams.get("date");
  if (!date) {
    return NextResponse.json({ error: "Tarih gerekli." }, { status: 400 });
  }
  await reopenDay(date);
  return NextResponse.json({ ok: true });
}
