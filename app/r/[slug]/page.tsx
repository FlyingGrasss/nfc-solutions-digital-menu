import { MenuApp } from "@/components/MenuApp";
import { getRestaurantConfig, listProducts, listRestaurantSlugs } from "@/lib/store";
import type { Metadata } from "next";

export const revalidate = 300;

export async function generateStaticParams() {
  const slugs = await listRestaurantSlugs();
  return slugs.map((slug) => ({ slug }));
}

export async function generateMetadata({
  params
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const config = await getRestaurantConfig(slug);
  const restaurant = config.restaurant;
  const title = restaurant.pageTitles.customer || `${restaurant.name} Menü`;
  const description = restaurant.metaDescription || `${restaurant.name} dijital menüsü.`;
  const canonicalPath = `/r/${restaurant.slug}`;
  const logo = restaurant.logo || undefined;
  return {
    title: {
      absolute: title
    },
    applicationName: restaurant.name,
    description,
    keywords: [restaurant.name, `${restaurant.name} menü`, "dijital menü", "QR menü", "restoran"],
    authors: [{ name: restaurant.name }],
    creator: restaurant.name,
    publisher: restaurant.name,
    alternates: { canonical: canonicalPath },
    manifest: `${canonicalPath}/manifest.webmanifest`,
    icons: logo ? {
      icon: [{ url: logo }],
      shortcut: [logo],
      apple: [{ url: logo }]
    } : undefined,
    formatDetection: {
      email: false,
      address: false,
      telephone: false
    },
    openGraph: {
      type: "website",
      locale: "tr_TR",
      url: canonicalPath,
      siteName: restaurant.name,
      title,
      description,
      images: logo ? [{ url: logo, alt: restaurant.logoAlt || restaurant.name }] : undefined
    },
    twitter: {
      card: logo ? "summary_large_image" : "summary",
      title,
      description,
      images: logo ? [logo] : undefined
    }
  };
}

export default async function RestaurantMenuPage({
  params
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  const [initialConfig, initialProducts] = await Promise.all([
    getRestaurantConfig(slug),
    listProducts(slug)
  ]);

  return (
    <MenuApp
      canOrder={false}
      restaurantSlug={slug}
      initialConfig={initialConfig}
      initialProducts={initialProducts}
    />
  );
}
