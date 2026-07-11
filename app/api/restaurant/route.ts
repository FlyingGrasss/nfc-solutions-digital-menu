import { NextRequest, NextResponse } from "next/server";
import { getRestaurantConfig, updateRestaurantProfile } from "@/lib/store";
import type { RestaurantPublic } from "@/lib/types";

export async function GET(request: NextRequest) {
  const restaurant = new URL(request.url).searchParams.get("restaurant");
  const config = await getRestaurantConfig(restaurant);
  return NextResponse.json(config);
}

export async function PATCH(request: NextRequest) {
  const restaurant = new URL(request.url).searchParams.get("restaurant");
  const body = (await request.json()) as {
    name?: string;
    logo?: string;
    logoAlt?: string;
    heroVideo?: string;
    phone?: string;
    landingHeading?: string;
    metaDescription?: string;
    orderingEnabled?: boolean;
    secureOrdering?: boolean;
    tableTokenDurationMinutes?: number;
    hero?: RestaurantPublic["hero"];
  };
  const config = await updateRestaurantProfile(body, restaurant);
  return NextResponse.json(config);
}
