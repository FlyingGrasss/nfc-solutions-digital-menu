import type { Route } from "next";
import type { Metadata } from "next";
import Link from "next/link";
import { listRestaurantChoices } from "@/lib/store";

export const metadata: Metadata = {
  title: "Dijital Menü Çözümleri",
  description: "NFC Solutions Turkey ile restoran dijital menülerini görüntüleyin ve yönetin.",
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: "tr_TR",
    url: "/",
    siteName: "NFC Solutions Turkey",
    title: "Dijital Menü Çözümleri | NFC Solutions Turkey",
    description: "NFC Solutions Turkey ile restoran dijital menülerini görüntüleyin ve yönetin.",
    images: [{ url: "/icon.png", width: 512, height: 512, alt: "NFC Solutions Turkey" }]
  },
  icons: { icon: "/favicon.ico", shortcut: "/favicon.ico", apple: "/icon.png" }
};

export default async function HomePage({
  searchParams
}: {
  searchParams: Promise<{ table?: string | string[] }>;
}) {
  const resolvedSearchParams = await searchParams;
  const rawTable = Array.isArray(resolvedSearchParams.table) ? resolvedSearchParams.table[0] : resolvedSearchParams.table;
  const table = rawTable?.trim() || undefined;
  const query = table ? `?table=${encodeURIComponent(table)}` : "";
  const restaurants = await listRestaurantChoices();

  return (
    <main className="min-h-screen px-5 py-8 sm:px-8">
      <section className="mx-auto flex w-full max-w-3xl flex-col gap-6">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-muted-foreground">Restoran seç</p>
          <h1 className="mt-2 font-display text-4xl font-bold text-primary sm:text-5xl">Menüye devam et</h1>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {restaurants.map((restaurant) => (
            <Link
              key={restaurant.slug}
              href={`/${restaurant.slug}${query}` as Route}
              className="flex min-h-28 items-center gap-4 rounded-2xl border border-border bg-card p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg"
            >
              {restaurant.logo ? (
                <img
                  src={restaurant.logo}
                  alt={restaurant.logoAlt || restaurant.name}
                  className="h-16 w-16 rounded-xl object-cover"
                />
              ) : (
                <span className="flex h-16 w-16 items-center justify-center rounded-xl bg-secondary font-display text-2xl font-bold text-primary">
                  {restaurant.name.slice(0, 1)}
                </span>
              )}
              <span className="min-w-0">
                <span className="block truncate text-lg font-bold text-card-foreground">{restaurant.name}</span>
                <span className="mt-1 block text-sm text-muted-foreground">/{restaurant.slug}</span>
              </span>
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}
