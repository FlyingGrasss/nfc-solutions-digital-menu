import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth";
import { LoginForm } from "@/components/LoginForm";

export default async function LoginPage() {
  const session = await getServerSession();
  if (session) redirect(session.role === "admin" ? "/admin" : `/staff/${session.role}`);
  return <LoginForm />;
}
