"use client";

import Image from "next/image";
import { LockKeyhole } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { restaurant } from "@/lib/menu-data";
import type { RestaurantConfig } from "@/lib/types";

export function LoginForm({ restaurantSlug, config, nextPath }: { restaurantSlug?: string; config?: RestaurantConfig; nextPath?: string }) {
  const searchParams = useSearchParams();
  const loginRestaurant = config?.restaurant ?? restaurant;
  const [name, setName] = useState("Admin");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    setError("");
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, password, restaurantSlug, next: nextPath ?? searchParams.get("next") })
    });
    const json = (await response.json().catch(() => ({}))) as { error?: string; next?: string };
    setLoading(false);
    if (!response.ok) {
      setError(json.error ?? "Giriş başarısız.");
      return;
    }
    window.location.href = json.next ?? (restaurantSlug ? `/${restaurantSlug}/admin` : "/");
  };

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-10">
      <form onSubmit={submit} className="w-full max-w-sm rounded-3xl border border-border bg-card p-6 text-center shadow-[var(--shadow-warm)]">
        <div className="mx-auto h-28 w-28 overflow-hidden rounded-full bg-white p-2 shadow-[var(--shadow-soft)]">
          <Image src={loginRestaurant.logo} alt={loginRestaurant.name} width={112} height={112} className="h-full w-full object-contain" />
        </div>
        <h1 className="mt-5 font-display text-3xl font-bold text-primary">Yönetim Girişi</h1>
        <p className="mt-2 text-sm text-muted-foreground">Adınızı ve şifrenizi girin.</p>
        <div className="mt-6 grid gap-3 text-left">
          <label className="grid gap-1">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Ad</span>
            <input value={name} onChange={(event) => setName(event.target.value)} className="h-12 rounded-xl border border-border bg-background px-3 font-semibold outline-none ring-primary/20 focus:ring-4" />
          </label>
          <label className="grid gap-1">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Şifre</span>
            <input value={password} onChange={(event) => setPassword(event.target.value)} type="password" className="h-12 rounded-xl border border-border bg-background px-3 font-semibold outline-none ring-primary/20 focus:ring-4" />
          </label>
          {error ? <p className="rounded-xl bg-destructive/10 p-3 text-center text-sm font-semibold text-destructive">{error}</p> : null}
          <button disabled={loading} className="flex h-12 items-center justify-center gap-2 rounded-xl bg-primary text-sm font-bold text-primary-foreground disabled:opacity-50">
            <LockKeyhole className="h-4 w-4" />
            {loading ? "Giriş yapılıyor..." : "Giriş Yap"}
          </button>
        </div>
      </form>
    </main>
  );
}
