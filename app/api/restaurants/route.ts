import { NextResponse } from "next/server";
import { listRestaurantChoices } from "@/lib/store";

export async function GET() {
  const restaurants = await listRestaurantChoices();
  return NextResponse.json({ restaurants });
}
