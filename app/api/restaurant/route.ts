import { NextRequest, NextResponse } from "next/server";
import { authorizeRestaurantSession, restaurantAuthResponse, roleSets } from "@/lib/auth";
import { getRestaurantConfig, updateRestaurantProfile } from "@/lib/store";
import type { RestaurantPublic } from "@/lib/types";

export async function GET(request: NextRequest) {
  const restaurant = new URL(request.url).searchParams.get("restaurant");
  const config = await getRestaurantConfig(restaurant);
  return NextResponse.json(config);
}

export async function PATCH(request: NextRequest) {
  const restaurant = new URL(request.url).searchParams.get("restaurant");
  const access = await authorizeRestaurantSession(restaurant, request, roleSets.admin);
  if (!access.ok) return restaurantAuthResponse(access);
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
  const config = await updateRestaurantProfile(body, access.session.restaurantSlug);
  return NextResponse.json(config);
}
