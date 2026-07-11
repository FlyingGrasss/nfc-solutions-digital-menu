import { AdminApp } from "@/components/AdminApp";
import { LoginForm } from "@/components/LoginForm";
import { getServerSession } from "@/lib/auth";
import { getRestaurantConfig, getSettings, listOrders, listProducts, listTableGroups } from "@/lib/store";
import { notFound, redirect } from "next/navigation";
import type { Route } from "next";
import type { StaffRole } from "@/lib/types";

const roles: StaffRole[] = ["garson", "kasiyer", "mutfak", "bar"];

export default async function TenantStaffPage({ params }: { params: Promise<{ slug: string; role: string }> }) {
  const { slug, role } = await params;
  if (!roles.includes(role as StaffRole)) notFound();
  const config = await getRestaurantConfig(slug);
  if (config.restaurant.slug !== slug.toLocaleLowerCase("tr-TR")) notFound();
  const staffRole = role as StaffRole;
  const session = await getServerSession();
  if (!session) return <LoginForm restaurantSlug={config.restaurant.slug} config={config} nextPath={`/${config.restaurant.slug}/staff/${role}`} />;
  if (session.restaurantSlug !== config.restaurant.slug) redirect(`/${session.restaurantSlug}/admin` as Route);
  if (session.role !== "admin" && session.role !== staffRole) redirect(`/${config.restaurant.slug}/staff/${session.role}` as Route);
  const station = staffRole === "mutfak" ? "kitchen" : staffRole === "bar" ? "bar" : undefined;
  const [orders, settings, tableGroups, products] = await Promise.all([
    listOrders({ active: true, station, restaurantSlug: config.restaurant.slug }),
    getSettings(config.restaurant.slug),
    listTableGroups(config.restaurant.slug),
    listProducts(config.restaurant.slug)
  ]);
  return <AdminApp role={staffRole} restaurantSlug={config.restaurant.slug} initialConfig={config} initialSnapshot={{ orders, settings, tableGroups, products }} />;
}
