import { AdminApp } from "@/components/AdminApp";
import { getServerSession } from "@/lib/auth";
import { getRestaurantConfig, getSettings, listOrders, listProducts, listTableGroups } from "@/lib/store";
import { redirect } from "next/navigation";

export default async function TenantAdminPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const config = await getRestaurantConfig(slug);
  const session = await getServerSession();
  if (!session) redirect(`/${config.restaurant.slug}/admin/login?next=/${config.restaurant.slug}/admin`);
  if (session.restaurantSlug !== config.restaurant.slug) redirect(`/${session.restaurantSlug}/admin`);
  if (session.role !== "admin") redirect(`/${config.restaurant.slug}/staff/${session.role}`);
  const [orders, settings, tableGroups, products] = await Promise.all([
    listOrders({ active: true, restaurantSlug: config.restaurant.slug }),
    getSettings(config.restaurant.slug),
    listTableGroups(config.restaurant.slug),
    listProducts(config.restaurant.slug)
  ]);
  return <AdminApp role="admin" restaurantSlug={config.restaurant.slug} initialConfig={config} initialSnapshot={{ orders, settings, tableGroups, products }} />;
}
