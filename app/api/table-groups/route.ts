import { NextRequest, NextResponse } from "next/server";
import { createTableGroup, deleteTableGroup, listTableGroups } from "@/lib/store";

export async function GET() {
  const groups = await listTableGroups();
  return NextResponse.json({ groups });
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { member_tables?: string[] };
    if (!Array.isArray(body.member_tables) || body.member_tables.length < 2) {
      return NextResponse.json({ error: "En az iki masa seçilmeli." }, { status: 400 });
    }
    const group = await createTableGroup(body.member_tables);
    return NextResponse.json({ group }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Masalar birleştirilemedi." }, { status: 400 });
  }
}

export async function DELETE(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Grup gerekli." }, { status: 400 });
  const group = await deleteTableGroup(id);
  return NextResponse.json({ group });
}
