"use client";

import Image from "next/image";
import { Check, Minus, Plus, ShoppingBag, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { categories, products as defaultProducts, restaurant } from "@/lib/menu-data";
import type { OptionGroup, OrderItem, Product } from "@/lib/types";
import { cn, currency } from "@/lib/utils";

type CartItem = OrderItem & { key: string };

export function MenuApp({ initialTable }: { initialTable?: string }) {
  const [activeCategory, setActiveCategory] = useState(categories[0]?.id ?? "");
  const [menuProducts, setMenuProducts] = useState<Product[]>(defaultProducts);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [drawer, setDrawer] = useState<"closed" | "review" | "success">("closed");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});

  useEffect(() => {
    let cancelled = false;
    fetch("/api/products")
      .then((response) => response.json())
      .then((json: { products?: Product[] }) => {
        if (!cancelled && json.products?.length) setMenuProducts(json.products);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const groupedProducts = useMemo(() => {
    const map = new Map<string, Product[]>();
    for (const product of menuProducts) {
      const group = map.get(product.category) ?? [];
      group.push(product);
      map.set(product.category, group);
    }
    return map;
  }, [menuProducts]);

  const cartCount = cart.reduce((sum, item) => sum + item.qty, 0);
  const total = cart.reduce((sum, item) => sum + item.price * item.qty, 0);

  const scrollTo = (categoryId: string) => {
    setActiveCategory(categoryId);
    sectionRefs.current[categoryId]?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const addToCart = (product: Product, qty: number, optionText?: string, optionPrice?: number) => {
    const displayName = optionText ? `${product.name} (${optionText})` : product.name;
    const price = optionPrice ?? product.price;
    const key = `${product.id}:${optionText ?? ""}:${price}`;
    setCart((items) => {
      const found = items.find((item) => item.key === key);
      if (found) {
        return items.map((item) => (item.key === key ? { ...item, qty: item.qty + qty } : item));
      }
      return [
        ...items,
        {
          key,
          id: key,
          productId: product.id,
          name: displayName,
          price,
          qty,
          category: product.category,
          station: product.station
        }
      ];
    });
  };

  const changeQty = (key: string, delta: number) => {
    setCart((items) =>
      items
        .map((item) => (item.key === key ? { ...item, qty: Math.max(1, item.qty + delta) } : item))
        .filter((item) => item.qty > 0)
    );
  };

  const removeItem = (key: string) => {
    setCart((items) => items.filter((item) => item.key !== key));
  };

  const submitOrder = async () => {
    if (!initialTable || cart.length === 0) return;
    setIsSubmitting(true);
    try {
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          table_no: initialTable,
          items: cart.map(({ key: _key, ...item }) => item)
        })
      });
      if (!response.ok) throw new Error("Sipariş gönderilemedi");
      setCart([]);
      setDrawer("success");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen pb-28">
      <header className="relative overflow-hidden bg-[#3D0F18] text-primary-foreground">
        <div className="absolute inset-0">
          <Image src={categories[0].image} alt="" fill priority className="object-cover opacity-35" />
          <div className="absolute inset-0 bg-gradient-to-b from-[#3D0F18]/50 via-[#3D0F18]/80 to-background" />
        </div>
        <div className="relative mx-auto flex min-h-[280px] max-w-5xl flex-col justify-end px-4 pb-7 pt-6">
          <div className="mb-5 h-24 w-24 overflow-hidden rounded-full bg-white/95 p-2 shadow-[var(--shadow-warm)]">
            <Image src={restaurant.logo} alt={restaurant.name} width={96} height={96} className="h-full w-full object-contain" />
          </div>
          <p className="text-xs font-bold uppercase tracking-[0.22em] text-[#E8B4A0]">Dijital Menü</p>
          <h1 className="font-display text-5xl font-bold tracking-wide">{restaurant.name}</h1>
          <p className="mt-2 max-w-lg text-sm leading-relaxed text-primary-foreground/80">
            Masanızdan sipariş verin; mutfak ve servis ekranına anında düşsün.
          </p>
        </div>
      </header>

      <section className="relative z-10 -mt-9 px-4">
        <div className="mx-auto grid max-w-5xl grid-cols-2 gap-3 sm:grid-cols-3">
          {categories.map((category) => (
            <button
              key={category.id}
              onClick={() => scrollTo(category.id)}
              className="group overflow-hidden rounded-2xl border border-primary/15 bg-card text-left shadow-[var(--shadow-soft)] transition active:scale-[0.98]"
            >
              <div className="relative aspect-[4/3] overflow-hidden">
                <Image src={category.image} alt={category.label} fill className="object-cover transition duration-300 group-hover:scale-105" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/55 to-transparent" />
                <span className="absolute bottom-3 left-3 font-display text-xl font-bold text-white">{category.label}</span>
              </div>
            </button>
          ))}
        </div>
      </section>

      <nav className="sticky top-0 z-30 mt-6 border-b border-primary/15 bg-background/95 backdrop-blur">
        <div className="no-scrollbar mx-auto flex max-w-5xl gap-2 overflow-x-auto px-4 py-3">
          {categories.map((category) => (
            <button
              key={category.id}
              onClick={() => scrollTo(category.id)}
              className={cn(
                "shrink-0 rounded-full border px-5 py-2 font-display text-sm font-semibold uppercase tracking-wider transition",
                activeCategory === category.id
                  ? "border-primary bg-primary text-primary-foreground shadow-[var(--shadow-warm)]"
                  : "border-primary/25 bg-card text-primary hover:border-primary/50"
              )}
            >
              {category.label}
            </button>
          ))}
        </div>
      </nav>

      <main className="mx-auto max-w-5xl space-y-10 px-4 pt-6">
        {categories.map((category) => {
          const rows = groupedProducts.get(category.id) ?? [];
          return (
            <section
              key={category.id}
              ref={(node) => {
                sectionRefs.current[category.id] = node;
              }}
              className="scroll-mt-24"
            >
              <div
                className={cn(
                  "rounded-3xl p-4 shadow-[var(--shadow-soft)] sm:p-6",
                  category.dark ? "bg-[#3D0F18] text-[#F5E6D3]" : "border border-primary/15 bg-card"
                )}
              >
                <div className="mb-5 flex items-center gap-3">
                  <span className={cn("h-px flex-1", category.dark ? "bg-[#E8B4A0]/30" : "bg-primary/20")} />
                  <h2 className={cn("font-display text-2xl font-semibold uppercase tracking-wider", category.dark ? "text-[#F5E6D3]" : "text-primary")}>
                    {category.label}
                  </h2>
                  <span className={cn("h-px flex-1", category.dark ? "bg-[#E8B4A0]/30" : "bg-primary/20")} />
                </div>
                <div className={category.dark ? "space-y-3" : "grid grid-cols-1 gap-4 sm:grid-cols-2"}>
                  {rows.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      compact={!!category.dark}
                      cartQuantity={cart.filter((item) => item.productId === product.id).reduce((sum, item) => sum + item.qty, 0)}
                      onAdd={addToCart}
                    />
                  ))}
                  {rows.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">Bu kategoride ürün yok.</p> : null}
                </div>
              </div>
            </section>
          );
        })}
      </main>

      {cartCount > 0 ? (
        <div className="fixed inset-x-0 bottom-0 z-40 bg-gradient-to-t from-background via-background to-background/80 px-4 pb-4 pt-3">
          <button
            onClick={() => setDrawer("review")}
            className="mx-auto flex w-full max-w-5xl items-center justify-between rounded-2xl px-5 py-4 text-primary-foreground shadow-[var(--shadow-warm)] transition active:scale-[0.99]"
            style={{ background: "var(--gradient-warm)" }}
          >
            <span className="flex items-center gap-3">
              <span className="relative flex h-9 w-9 items-center justify-center rounded-full bg-white/20">
                <ShoppingBag className="h-5 w-5" />
                <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-background px-1 text-[11px] font-bold text-foreground">
                  {cartCount}
                </span>
              </span>
              <span className="font-semibold">Siparişi Görüntüle</span>
            </span>
            <span className="font-bold">{currency(total)}</span>
          </button>
        </div>
      ) : null}

      <CartDrawer
        state={drawer}
        tableNo={initialTable}
        cart={cart}
        total={total}
        isSubmitting={isSubmitting}
        onClose={() => setDrawer("closed")}
        onQty={changeQty}
        onRemove={removeItem}
        onSubmit={submitOrder}
      />
    </div>
  );
}

function ProductCard({
  product,
  compact,
  cartQuantity,
  onAdd
}: {
  product: Product;
  compact: boolean;
  cartQuantity: number;
  onAdd: (product: Product, qty: number, optionText?: string, optionPrice?: number) => void;
}) {
  const [qty, setQty] = useState(1);
  const [single, setSingle] = useState<Record<string, string>>(() => {
    const values: Record<string, string> = {};
    product.options?.forEach((group) => {
      if (group.mode === "single") values[group.key] = group.values[0];
      if (group.mode === "portion") values[group.key] = group.values[0]?.name;
    });
    return values;
  });
  const [multi, setMulti] = useState<Record<string, string[]>>({});

  const selected = useMemo(() => {
    const parts: string[] = [];
    let price = product.price;
    for (const group of product.options ?? []) {
      if (group.mode === "single") parts.push(single[group.key]);
      if (group.mode === "portion") {
        const value = group.values.find((row) => row.name === single[group.key]) ?? group.values[0];
        if (value) {
          parts.push(value.name);
          price = value.price;
        }
      }
      if (group.mode === "multi") {
        const current = multi[group.key] ?? [];
        if (group.max !== undefined && current.length !== group.max) return { ok: false, parts: [], price };
        if (group.max === undefined && current.length === 0) return { ok: false, parts: [], price };
        parts.push(current.join(" + "));
      }
    }
    return { ok: true, parts, price };
  }, [multi, product.options, product.price, single]);

  const toggleMulti = (group: Extract<OptionGroup, { mode: "multi" }>, value: string) => {
    setMulti((current) => {
      const existing = current[group.key] ?? [];
      if (existing.includes(value)) return { ...current, [group.key]: existing.filter((row) => row !== value) };
      if (group.max !== undefined && existing.length >= group.max) return current;
      return { ...current, [group.key]: [...existing, value] };
    });
  };

  const submit = () => {
    if (!selected.ok) return;
    onAdd(product, qty, selected.parts.length ? selected.parts.join(" • ") : undefined, selected.price);
    setQty(1);
  };

  return (
    <article className={cn("overflow-hidden bg-card shadow-[var(--shadow-soft)]", compact ? "rounded-[20px]" : "rounded-3xl border border-border")}>
      <div className={compact ? "flex gap-4 p-4" : ""}>
        <div className={cn("relative overflow-hidden bg-accent", compact ? "w-[100px] shrink-0 rounded-2xl aspect-[2/3]" : "aspect-[16/10] w-full")}>
          <Image src={product.image} alt={product.name} fill className={compact ? "object-cover" : "object-cover"} />
          <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/45 to-transparent" />
          <span className="absolute bottom-3 left-3 rounded-full bg-white/95 px-3 py-1.5 text-sm font-bold text-primary shadow-sm">
            {currency(selected.price)}
          </span>
        </div>
        <div className={cn("space-y-4", compact ? "flex min-w-0 flex-1 flex-col" : "p-5")}>
          <div>
            <h3 className="font-display text-lg font-bold leading-snug text-foreground">{product.name}</h3>
            <p className={cn("mt-2 leading-relaxed text-muted-foreground", compact ? "line-clamp-2 text-xs" : "text-sm")}>{product.description}</p>
          </div>

          {product.options?.map((group) => (
            <div key={group.key} className="rounded-2xl bg-secondary/60 p-3">
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-foreground">{group.label}</p>
              <div className="flex flex-wrap gap-2">
                {group.mode === "portion"
                  ? group.values.map((value) => (
                      <button
                        key={value.name}
                        onClick={() => setSingle((current) => ({ ...current, [group.key]: value.name }))}
                        className={cn(
                          "min-h-10 rounded-full border px-3 text-sm font-medium transition",
                          single[group.key] === value.name ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background"
                        )}
                      >
                        {value.name} <span className="font-bold">{currency(value.price)}</span>
                      </button>
                    ))
                  : group.values.map((value) => {
                      const active = group.mode === "single" ? single[group.key] === value : (multi[group.key] ?? []).includes(value);
                      const disabled = group.mode === "multi" && !active && group.max !== undefined && (multi[group.key] ?? []).length >= group.max;
                      return (
                        <button
                          key={value}
                          disabled={disabled}
                          onClick={() => (group.mode === "single" ? setSingle((current) => ({ ...current, [group.key]: value })) : toggleMulti(group, value))}
                          className={cn(
                            "min-h-10 rounded-full border px-3 text-sm font-medium transition disabled:opacity-40",
                            active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background"
                          )}
                        >
                          {value}
                        </button>
                      );
                    })}
              </div>
            </div>
          ))}

          <div className="mt-auto flex items-stretch gap-3">
            <div className="flex items-center gap-1 rounded-full bg-secondary p-1">
              <button onClick={() => setQty((value) => Math.max(1, value - 1))} disabled={qty <= 1} className="flex h-11 w-11 items-center justify-center rounded-full bg-background shadow-sm">
                <Minus className="h-5 w-5 text-primary" />
              </button>
              <span className="w-8 text-center font-bold tabular-nums">{qty}</span>
              <button onClick={() => setQty((value) => value + 1)} className="flex h-11 w-11 items-center justify-center rounded-full bg-background shadow-sm">
                <Plus className="h-5 w-5 text-primary" />
              </button>
            </div>
            <button
              onClick={submit}
              disabled={!selected.ok}
              className="relative min-h-11 flex-1 overflow-hidden rounded-full px-4 text-sm font-bold text-primary-foreground shadow-[var(--shadow-warm)] disabled:opacity-50"
              style={{ background: "var(--gradient-warm)" }}
            >
              <span className="relative z-10 inline-flex items-center justify-center gap-2">
                <Plus className="h-4 w-4" />
                Ekle
              </span>
            </button>
          </div>
          {cartQuantity > 0 ? <p className="text-center text-xs font-semibold text-primary">Siparişimde {cartQuantity} adet var</p> : null}
        </div>
      </div>
    </article>
  );
}

function CartDrawer({
  state,
  tableNo,
  cart,
  total,
  isSubmitting,
  onClose,
  onQty,
  onRemove,
  onSubmit
}: {
  state: "closed" | "review" | "success";
  tableNo?: string;
  cart: CartItem[];
  total: number;
  isSubmitting: boolean;
  onClose: () => void;
  onQty: (key: string, delta: number) => void;
  onRemove: (key: string) => void;
  onSubmit: () => void;
}) {
  if (state === "closed") return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/45">
      <button className="absolute inset-0 cursor-default" aria-label="Kapat" onClick={onClose} />
      <div className="relative max-h-[92vh] w-full overflow-hidden rounded-t-3xl bg-card shadow-2xl">
        {state === "review" ? (
          <>
            <header className="flex items-start justify-between px-5 pb-1 pt-5">
              <div>
                <h2 className="text-2xl font-bold tracking-tight">Siparişim</h2>
                <p className="mt-1 text-xs text-muted-foreground">{cart.reduce((sum, item) => sum + item.qty, 0)} ürün</p>
              </div>
              <button onClick={onClose} className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary">
                <X className="h-5 w-5" />
              </button>
            </header>
            <div className="max-h-[54vh] space-y-3 overflow-y-auto px-4 pb-6 pt-3">
              {cart.map((item) => {
                const match = item.name.match(/^(.+?) \((.+)\)$/);
                const base = match?.[1] ?? item.name;
                const variants = match?.[2]?.split(" • ") ?? [];
                return (
                  <div key={item.key} className="rounded-2xl border border-border bg-card p-4 shadow-[var(--shadow-soft)]">
                    <div className="flex items-start gap-3">
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <p className="break-words font-semibold leading-snug">{base}</p>
                        {variants.length ? (
                          <div className="flex flex-wrap gap-1.5">
                            {variants.map((variant) => (
                              <span key={variant} className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium text-secondary-foreground">
                                {variant}
                              </span>
                            ))}
                          </div>
                        ) : null}
                        <p className="text-xs text-muted-foreground">
                          Birim: <span className="font-semibold text-foreground">{currency(item.price)}</span>
                        </p>
                      </div>
                      <span className="whitespace-nowrap text-sm font-bold text-primary">{currency(item.price * item.qty)}</span>
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1 rounded-full bg-secondary p-1">
                        <button onClick={() => onQty(item.key, -1)} disabled={item.qty <= 1} className="flex h-11 w-11 items-center justify-center rounded-full bg-background disabled:opacity-40">
                          <Minus className="h-5 w-5 text-primary" />
                        </button>
                        <span className="w-9 text-center font-bold tabular-nums">{item.qty}</span>
                        <button onClick={() => onQty(item.key, 1)} className="flex h-11 w-11 items-center justify-center rounded-full bg-primary text-primary-foreground">
                          <Plus className="h-5 w-5" />
                        </button>
                      </div>
                      <button onClick={() => onRemove(item.key)} className="flex h-11 w-11 items-center justify-center rounded-full bg-destructive/10 text-destructive">
                        <Trash2 className="h-5 w-5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            <footer className="space-y-3 border-t border-border bg-card/95 px-5 pb-6 pt-4">
              <div className="flex items-end justify-between">
                <span className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Toplam</span>
                <span className="text-3xl font-extrabold tabular-nums">{currency(total)}</span>
              </div>
              {!tableNo ? (
                <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-center text-sm text-destructive">
                  Masa bilgisi bulunamadı. Lütfen masanızdaki QR kodu okutarak menüye giriniz.
                </div>
              ) : (
                <div className="flex justify-between rounded-xl bg-secondary p-3 text-sm">
                  <span className="text-muted-foreground">Masa</span>
                  <span className="font-bold">{tableNo}</span>
                </div>
              )}
              <button
                disabled={!tableNo || cart.length === 0 || isSubmitting}
                onClick={onSubmit}
                className="relative h-14 w-full overflow-hidden rounded-2xl text-base font-bold text-primary-foreground shadow-[var(--shadow-warm)] disabled:opacity-50"
                style={{ background: "var(--gradient-warm)" }}
              >
                <span className="relative z-10">{isSubmitting ? "Gönderiliyor..." : "Sipariş Ver"}</span>
                <span className="animate-flashlight pointer-events-none absolute inset-y-0 -left-1/3 w-1/3 skew-x-12 bg-gradient-to-r from-transparent via-white/40 to-transparent" />
              </button>
            </footer>
          </>
        ) : (
          <div className="flex flex-col items-center bg-[color:var(--success)]/10 px-6 py-12 text-center">
            <div className="flex h-20 w-20 items-center justify-center rounded-full bg-[color:var(--success)] text-[color:var(--success-foreground)] shadow-[var(--shadow-warm)]">
              <Check className="h-10 w-10" strokeWidth={3} />
            </div>
            <h3 className="mt-6 text-2xl font-bold">Siparişiniz alındı</h3>
            <p className="mt-2 text-sm text-muted-foreground">Masa {tableNo} - siparişiniz hazırlanıyor.</p>
            <button onClick={onClose} className="mt-8 h-12 w-full rounded-xl font-bold text-primary-foreground" style={{ background: "var(--gradient-warm)" }}>
              Tamam
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
