import { redirect } from "next/navigation";
import type { Route } from "next";
import { getServerSession } from "@/lib/auth";
import { LoginForm } from "@/components/LoginForm";

export default async function LoginPage() {
  const session = await getServerSession();
  if (session) redirect(`/${session.restaurantSlug}/${session.role === "admin" ? "admin" : `staff/${session.role}`}` as Route);
  return <LoginForm />;
}
