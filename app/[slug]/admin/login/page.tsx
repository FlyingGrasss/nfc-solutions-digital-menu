import { LoginForm } from "@/components/LoginForm";
import { getServerSession } from "@/lib/auth";
import { getRestaurantConfig } from "@/lib/store";
import { notFound, redirect } from "next/navigation";
import type { Route } from "next";

export default async function TenantAdminLoginPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const config = await getRestaurantConfig(slug);
  if (config.restaurant.slug !== slug.toLocaleLowerCase("tr-TR")) notFound();
  const session = await getServerSession();
  if (session?.restaurantSlug === config.restaurant.slug) redirect(`/${config.restaurant.slug}/${session.role === "admin" ? "admin" : `staff/${session.role}`}` as Route);
  return <LoginForm restaurantSlug={config.restaurant.slug} config={config} />;
}
