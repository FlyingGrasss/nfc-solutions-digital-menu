import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/auth";

export async function GET(request: Request) {
  const session = await getServerSession(request);
  return NextResponse.json({ user: session ? { id: session.id, name: session.name, role: session.role, restaurantSlug: session.restaurantSlug } : null });
}
