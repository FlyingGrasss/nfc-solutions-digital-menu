import Link from "next/link";
import { redirect } from "next/navigation";
import { ChefHat, CreditCard, Utensils, Wine } from "lucide-react";
import { getServerSession } from "@/lib/auth";

const roles = [
  { href: "/staff/garson", label: "Garson", icon: Utensils },
  { href: "/staff/kasiyer", label: "Kasiyer", icon: CreditCard },
  { href: "/staff/mutfak", label: "Mutfak", icon: ChefHat },
  { href: "/staff/bar", label: "Bar", icon: Wine }
] as const;

export default async function StaffIndexPage() {
  const session = await getServerSession();
  if (!session) redirect("/login?next=/staff");
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center px-4 py-10">
      <h1 className="font-display text-4xl font-bold text-primary">Personel Girişi</h1>
      <p className="mt-2 text-sm text-muted-foreground">Rol ekranını seçin. Demo şifresi tüm roller için 1234.</p>
      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        {roles.map((role) => {
          const Icon = role.icon;
          return (
            <Link key={role.href} href={role.href} className="flex items-center gap-4 rounded-3xl border border-border bg-card p-5 shadow-[var(--shadow-soft)] transition hover:border-primary/40">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
                <Icon className="h-5 w-5" />
              </span>
              <span className="text-lg font-bold">{role.label}</span>
            </Link>
          );
        })}
      </div>
    </main>
  );
}
