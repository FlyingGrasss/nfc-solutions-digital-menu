import { getRestaurantConfig } from "@/lib/store";

export const revalidate = 300;

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;
  const { restaurant } = await getRestaurantConfig(slug);
  const description = restaurant.metaDescription || `${restaurant.name} dijital menüsü.`;
  const icons = restaurant.logo
    ? [{ src: restaurant.logo, sizes: "any", purpose: "any" as const }]
    : [];

  return Response.json({
    id: `/r/${restaurant.slug}`,
    name: restaurant.name,
    short_name: restaurant.name,
    description,
    start_url: `/r/${restaurant.slug}`,
    scope: `/r/${restaurant.slug}`,
    lang: "tr",
    display: "standalone",
    background_color: "#fff8f2",
    theme_color: "#7f0d20",
    icons
  }, {
    headers: { "Content-Type": "application/manifest+json; charset=utf-8" }
  });
}
