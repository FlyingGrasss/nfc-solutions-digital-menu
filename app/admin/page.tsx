import { AdminApp } from "@/components/AdminApp";
import { getServerSession } from "@/lib/auth";
import { redirect } from "next/navigation";

export default async function AdminPage() {
  const session = await getServerSession();
  if (!session) redirect("/login?next=/admin");
  if (session.role !== "admin") redirect(`/staff/${session.role}`);
  return <AdminApp role="admin" />;
}
