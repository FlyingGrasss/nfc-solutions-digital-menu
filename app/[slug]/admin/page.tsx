import { AdminApp } from "@/components/AdminApp";
import { LoginForm } from "@/components/LoginForm";
import { getServerSession } from "@/lib/auth";
import { getRestaurantConfig, getSettings, listOrders, listProducts, listTableGroups } from "@/lib/store";
import { notFound, redirect } from "next/navigation";
import type { Route } from "next";

export default async function TenantAdminPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const config = await getRestaurantConfig(slug);
  if (config.restaurant.slug !== slug.toLocaleLowerCase("tr-TR")) notFound();
  const session = await getServerSession();
  if (!session) return <LoginForm restaurantSlug={config.restaurant.slug} config={config} nextPath={`/${config.restaurant.slug}/admin`} />;
  if (session.restaurantSlug !== config.restaurant.slug) redirect(`/${session.restaurantSlug}/admin` as Route);
  if (session.role !== "admin") redirect(`/${config.restaurant.slug}/staff/${session.role}` as Route);
  const [orders, settings, tableGroups, products] = await Promise.all([
    listOrders({ active: true, restaurantSlug: config.restaurant.slug }),
    getSettings(config.restaurant.slug),
    listTableGroups(config.restaurant.slug),
    listProducts(config.restaurant.slug)
  ]);
  return <AdminApp role="admin" restaurantSlug={config.restaurant.slug} initialConfig={config} initialSnapshot={{ orders, settings, tableGroups, products }} />;
}
