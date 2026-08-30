import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, UtensilsCrossed } from "lucide-react";

export const metadata: Metadata = {
  title: "Menü bulunamadı",
  description: "Aradığınız dijital menü bulunamadı.",
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return (
    <main className="grid min-h-screen place-items-center bg-background px-5 py-10 text-foreground">
      <section className="w-full max-w-lg text-center">
        <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-secondary text-primary shadow-[var(--shadow-soft)]">
          <UtensilsCrossed className="h-9 w-9" aria-hidden="true" />
        </div>
        <p className="mt-8 text-xs font-bold uppercase tracking-[0.24em] text-muted-foreground">404 · Menü bulunamadı</p>
        <h1 className="mt-3 font-display text-5xl font-bold leading-tight text-primary sm:text-6xl">Bu menü mevcut değil.</h1>
        <p className="mx-auto mt-5 max-w-md text-sm leading-6 text-muted-foreground">Bağlantı kaldırılmış veya adres yanlış yazılmış olabilir.</p>
        <Link href="/" className="mt-8 inline-flex min-h-12 items-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-bold text-primary-foreground shadow-[var(--shadow-warm)] transition hover:-translate-y-0.5 hover:brightness-110">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Menü seçimine dön
        </Link>
      </section>
    </main>
  );
}
