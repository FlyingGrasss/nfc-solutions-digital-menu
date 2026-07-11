import { NextRequest, NextResponse } from "next/server";
import { createTableGroup, deleteTableGroup, listTableGroups } from "@/lib/store";

export async function GET(request: NextRequest) {
  const groups = await listTableGroups(new URL(request.url).searchParams.get("restaurant"));
  return NextResponse.json({ groups });
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { member_tables?: string[]; restaurantSlug?: string | null };
    if (!Array.isArray(body.member_tables) || body.member_tables.length < 2) {
      return NextResponse.json({ error: "En az iki masa seçilmeli." }, { status: 400 });
    }
    const group = await createTableGroup(body.member_tables, body.restaurantSlug);
    return NextResponse.json({ group }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Masalar birleştirilemedi." }, { status: 400 });
  }
}

export async function DELETE(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  const restaurant = searchParams.get("restaurant");
  if (!id) return NextResponse.json({ error: "Grup gerekli." }, { status: 400 });
  const group = await deleteTableGroup(id, restaurant);
  return NextResponse.json({ group });
}
