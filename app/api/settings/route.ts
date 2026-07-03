import { NextRequest, NextResponse } from "next/server";
import { getSettings, updateSettings } from "@/lib/store";

export async function GET() {
  const settings = await getSettings();
  return NextResponse.json({ settings });
}

export async function PATCH(request: NextRequest) {
  const body = (await request.json()) as { total_tables?: number };
  const total = Number(body.total_tables);
  if (!Number.isInteger(total) || total < 1 || total > 200) {
    return NextResponse.json({ error: "Masa sayısı 1-200 arasında olmalı." }, { status: 400 });
  }
  const settings = await updateSettings(total);
  return NextResponse.json({ settings });
}
