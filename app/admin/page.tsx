import { AdminApp } from "@/components/AdminApp";
import { getServerSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import type { Route } from "next";

export default async function AdminPage() {
  const session = await getServerSession();
  if (!session) redirect("/pizzavenedik/admin/login?next=/pizzavenedik/admin");
  redirect(`/${session.restaurantSlug}/${session.role === "admin" ? "admin" : `staff/${session.role}`}` as Route);
}
