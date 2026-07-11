import type { Metadata } from "next";
import { getRestaurantConfig } from "@/lib/store";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const config = await getRestaurantConfig(slug);
  const name = config.restaurant.name;
  const title = config.restaurant.pageTitles.admin || `${name} Admin`;
  const description = `${name} yönetim paneli.`;
  const logo = config.restaurant.logo || undefined;
  return {
    title: { absolute: title },
    applicationName: `${name} Admin`,
    description,
    authors: [{ name }],
    creator: name,
    publisher: name,
    robots: { index: false, follow: false },
    icons: logo ? { icon: [{ url: logo }], shortcut: [logo], apple: [{ url: logo }] } : undefined,
    openGraph: { type: "website", locale: "tr_TR", siteName: `${name} Admin`, title, description, images: logo ? [{ url: logo, alt: config.restaurant.logoAlt || name }] : undefined },
    twitter: { card: logo ? "summary_large_image" : "summary", title, description, images: logo ? [logo] : undefined }
  };
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return children;
}
