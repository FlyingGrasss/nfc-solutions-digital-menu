import { put } from "@vercel/blob";
import { NextRequest, NextResponse } from "next/server";
import { authorizeRestaurantSession, restaurantAuthResponse, roleSets } from "@/lib/auth";

const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);

export async function POST(request: NextRequest) {
  const form = await request.formData();
  const access = await authorizeRestaurantSession(String(form.get("restaurantSlug") ?? ""), request, roleSets.admin);
  if (!access.ok) return restaurantAuthResponse(access);
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Görsel dosyası gerekli." }, { status: 400 });
  }
  if (!allowedTypes.has(file.type)) {
    return NextResponse.json({ error: "JPG, PNG, WebP veya AVIF yükleyin." }, { status: 400 });
  }

  const safeName = file.name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();
  const pathname = `menu/${Date.now()}-${safeName || "image"}`;
  const blob = await put(pathname, file, {
    access: "public",
    addRandomSuffix: true
  });

  return NextResponse.json({ url: blob.url, pathname: blob.pathname, contentType: blob.contentType });
}
