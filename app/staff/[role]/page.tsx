import { notFound, redirect } from "next/navigation";
import { AdminApp } from "@/components/AdminApp";
import { getServerSession } from "@/lib/auth";
import type { StaffRole } from "@/lib/types";

const roles: StaffRole[] = ["garson", "kasiyer", "mutfak", "bar"];

export default async function StaffRolePage({
  params
}: {
  params: Promise<{ role: string }>;
}) {
  const { role } = await params;
  if (!roles.includes(role as StaffRole)) notFound();
  const staffRole = role as StaffRole;
  const session = await getServerSession();
  if (!session) redirect(`/pizzavenedik/admin/login?next=/pizzavenedik/staff/${role}`);
  if (session.role !== "admin" && session.role !== staffRole) redirect(`/${session.restaurantSlug}/staff/${session.role}`);
  return <AdminApp role={staffRole} restaurantSlug={session.restaurantSlug} />;
}
