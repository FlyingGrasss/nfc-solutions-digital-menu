"use client";

import Image from "next/image";
import { Check, ChevronDown, Minus, Plus, ShoppingBag, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  categories as fallbackCategories,
  products as defaultProducts,
  restaurant as fallbackRestaurant,
} from "@/lib/menu-data";
import type { OptionGroup, Order, OrderItem, OrderStatus, Product, RestaurantConfig } from "@/lib/types";
import { cn, currency, isAvailabilityDisabled } from "@/lib/utils";

type CartItem = OrderItem & { key: string };

const activeOrderStatusLabels: Record<OrderStatus, string> = {
  new: "Onay Bekliyor",
  approved: "Hazırlanıyor",
  ready: "Mutfakta Hazır",
  served: "Servis Edildi",
  paid: "Ödendi",
  completed: "Ödeme Alındı",
  cancelled: "İptal Edildi"
};

export function MenuApp({
  initialTable,
  canOrder = false,
  restaurantSlug,
  initialConfig,
  initialProducts
}: {
  initialTable?: string;
  canOrder?: boolean;
  restaurantSlug?: string;
  initialConfig?: RestaurantConfig;
  initialProducts?: Product[];
}) {
  const startingConfig = initialConfig ?? { restaurant: fallbackRestaurant, categories: fallbackCategories };
  const [config, setConfig] = useState<RestaurantConfig>(startingConfig);
  const categories = config.categories;
  const restaurant = config.restaurant;
  const [activeCategory, setActiveCategory] = useState(startingConfig.categories[0]?.id ?? "");
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [menuProducts, setMenuProducts] = useState<Product[]>(initialProducts?.length ? initialProducts : defaultProducts);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [orderNote, setOrderNote] = useState("");
  const [manualTable, setManualTable] = useState("");
  const [confirmedManualTable, setConfirmedManualTable] = useState("");
  const [tableAuthorized, setTableAuthorized] = useState(false);
  const [drawer, setDrawer] = useState<"closed" | "review" | "success">("closed");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [showOrderDisabledWarning, setShowOrderDisabledWarning] = useState(false);
  const [placedOrders, setPlacedOrders] = useState<Order[]>([]);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [activeOrdersExpanded, setActiveOrdersExpanded] = useState(false);
  const [expandedSubcategories, setExpandedSubcategories] = useState<
    Record<string, boolean>
  >({});
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});

  const tableNo = initialTable ?? confirmedManualTable;
  const canSubmitOrder = restaurant.orderingEnabled && (canOrder || (!restaurant.secureOrdering && Boolean(tableNo)) || tableAuthorized);

  useEffect(() => {
    if (initialTable || typeof window === "undefined") return;
    const table = new URLSearchParams(window.location.search).get("table")?.trim();
    if (!table) return;
    setConfirmedManualTable(table);
  }, [initialTable]);

  useEffect(() => {
    if (!initialConfig) return;
    setConfig(initialConfig);
    setActiveCategory((current) => initialConfig.categories.some((category) => category.id === current) ? current : initialConfig.categories[0]?.id ?? "");
  }, [initialConfig]);

  useEffect(() => {
    if (initialProducts?.length) setMenuProducts(initialProducts);
  }, [initialProducts]);

  useEffect(() => {
    if (!categories.length || typeof window === "undefined") return;
    let frame = 0;
    const updateActiveCategory = () => {
      frame = 0;
      const marker = Math.min(window.innerHeight * 0.35, 260);
      let current = categories[0]?.id ?? "";
      for (const category of categories) {
        const node = document.getElementById(category.id) ?? sectionRefs.current[category.id];
        if (!node) continue;
        if (node.getBoundingClientRect().top <= marker) current = category.id;
      }
      if (current) setActiveCategory((value) => value === current ? value : current);
    };
    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(updateActiveCategory);
    };
    updateActiveCategory();
    const interval = window.setInterval(updateActiveCategory, 250);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.clearInterval(interval);
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [categories]);

  useEffect(() => {
    let cancelled = false;
    const params = restaurantSlug ? `?restaurant=${encodeURIComponent(restaurantSlug)}` : "";
    fetch(`/api/restaurant${params}`)
      .then((response) => response.json())
      .then((json: RestaurantConfig) => {
        if (cancelled) return;
        setConfig(json);
        setActiveCategory((current) => json.categories.some((category) => category.id === current) ? current : json.categories[0]?.id ?? "");
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [restaurantSlug]);

  useEffect(() => {
    let cancelled = false;
    if (!tableNo || !restaurant.secureOrdering) {
      setTableAuthorized(!restaurant.secureOrdering && Boolean(tableNo));
      return () => { cancelled = true; };
    }
    setTableAuthorized(false);
    const params = new URLSearchParams({ table: tableNo });
    if (restaurantSlug) params.set("restaurant", restaurantSlug);
    fetch(`/api/table-session?${params.toString()}`)
      .then((response) => response.json() as Promise<{ authorized?: boolean }>)
      .then((json) => { if (!cancelled) setTableAuthorized(Boolean(json.authorized)); })
      .catch(() => { if (!cancelled) setTableAuthorized(false); });
    return () => { cancelled = true; };
  }, [restaurant.secureOrdering, restaurantSlug, tableNo]);

  // Fetch products from DB (live stock/availability)
  useEffect(() => {
    let cancelled = false;
    const params = restaurantSlug ? `?restaurant=${encodeURIComponent(restaurantSlug)}` : "";
    fetch(`/api/products${params}`)
      .then((response) => response.json())
      .then((json: { products?: Product[] }) => {
        if (!cancelled && json.products?.length) setMenuProducts(json.products);
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [restaurantSlug]);

  // Fetch active orders for this table (so they persist across refreshes)
  const fetchTableOrders = useCallback(async (tbl: string) => {
    try {
      const params = new URLSearchParams({ active: "1", table_no: tbl });
      if (restaurantSlug) params.set("restaurant", restaurantSlug);
      const res = await fetch(`/api/orders?${params.toString()}`);
      if (!res.ok) return;
      const data = await res.json() as { orders?: Order[] };
      if (data.orders) setPlacedOrders(data.orders);
    } catch { /* ignore */ }
  }, [restaurantSlug]);

  useEffect(() => {
    if (tableNo) fetchTableOrders(tableNo);
  }, [tableNo]);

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
    sectionRefs.current[categoryId]?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  };

  const addToCart = (
    product: Product,
    qty: number,
    optionText?: string,
    optionPrice?: number,
  ) => {
    const displayName = optionText
      ? `${product.name} (${optionText})`
      : product.name;
    const price = optionPrice ?? product.price;
    const key = `${product.id}:${optionText ?? ""}:${price}`;
    setCart((items) => {
      const found = items.find((item) => item.key === key);
      if (found) {
        return items.map((item) =>
          item.key === key ? { ...item, qty: item.qty + qty } : item,
        );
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
          station: product.station,
        },
      ];
    });
  };

  const changeQty = (key: string, delta: number) => {
    setCart((items) =>
      items
        .map((item) =>
          item.key === key
            ? { ...item, qty: Math.max(1, item.qty + delta) }
            : item,
        )
        .filter((item) => item.qty > 0),
    );
  };

  const removeItem = (key: string) => {
    setCart((items) => items.filter((item) => item.key !== key));
  };

  const phoneHref = restaurant.contact.phone
    ? `tel:${restaurant.contact.phone.replace(/\s+/g, "")}`
    : "#";
  const heroBackground = restaurant.hero.backgroundImage || categories[0]?.image || restaurant.logo;
  const heroButtons = restaurant.hero.buttons.length
    ? restaurant.hero.buttons
    : categories.slice(0, 3).map((category, index) => ({
      label: category.label,
      kind: "category" as const,
      target: category.id,
      variant: index === 1 ? "secondary" as const : "primary" as const
    }));

  const submitOrder = async () => {
    if (!tableNo || cart.length === 0) return;
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          table_no: tableNo,
          items: cart.map(({ key: _key, ...item }) => item),
          note: orderNote.trim() || undefined,
          restaurantSlug,
        }),
      });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({})) as { error?: string };
        throw new Error(errData.error ?? "Sipariş gönderilemedi");
      }
      setCart([]);
      setOrderNote("");
      // Refresh all orders for this table from the server
      await fetchTableOrders(tableNo);
      setDrawer("success");
    } catch (error) {
      setSubmitError(
        error instanceof Error ? error.message : "Sipariş gönderilemedi",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const confirmManualTable = () => {
    const table = manualTable.trim();
    if (!table) return;
    setConfirmedManualTable(table);
    const url = new URL(window.location.href);
    url.searchParams.set("table", table);
    window.history.replaceState(
      null,
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );
  };

  return (
    <div className="min-h-screen pb-28">
      <section
        aria-label={restaurant.name}
        className="relative isolate overflow-hidden text-white"
      >
        <Image
          src={heroBackground}
          alt=""
          fill
          priority
          className="object-cover object-center"
        />
        {restaurant.heroVideo ? (
          <video
            src={restaurant.heroVideo}
            autoPlay
            muted
            loop
            playsInline
            preload="auto"
            aria-hidden="true"
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : null}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.55)_0%,rgba(0,0,0,0.78)_60%,rgba(0,0,0,0.92)_100%)]"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-b from-black/40 via-transparent to-[#1a0a0e]"
        />
        <div className="relative z-10 mx-auto flex min-h-[88dvh] w-full max-w-md flex-col items-center px-6 pb-10 pt-14">
          <div className="flex flex-1 flex-col items-center justify-center text-center">
            <span
              aria-hidden="true"
              className="mb-5 inline-block h-px w-12 bg-[oklch(0.85_0.08_75)]/70"
            />
            <div className="relative rounded-3xl bg-white px-6 py-5 shadow-[0_20px_60px_-20px_rgba(0,0,0,0.8)] ring-1 ring-white/10 backdrop-blur-md">
              <Image
                src={restaurant.logo}
                alt={restaurant.logoAlt}
                width={320}
                height={320}
                loading="eager"
                className="h-auto w-52 drop-shadow-[0_6px_24px_rgba(0,0,0,0.85)]"
              />
            </div>
            {restaurant.hero.eyebrow ? (
              <p className="mt-5 text-[0.7rem] font-medium uppercase tracking-[0.42em] text-white/80">
                {restaurant.hero.eyebrow}
              </p>
            ) : null}
          </div>
          <nav
            aria-label={`${restaurant.name} menu`}
            className="flex w-full flex-col gap-3"
          >
            {heroButtons.map((button, index) => {
              const className = cn(
                "block w-full rounded-2xl px-6 py-4 text-center ring-1 backdrop-blur-md transition-all active:scale-[0.98]",
                button.variant === "secondary"
                  ? "bg-white/10 ring-white/20"
                  : index === 0
                    ? "bg-[oklch(0.42_0.13_25)]/95 ring-white/15"
                    : "bg-[oklch(0.42_0.13_25)]/80 ring-white/15",
              );
              const label = (
                <span className="font-display text-sm font-medium tracking-[0.32em] text-white">
                  {button.label.toLocaleUpperCase("tr-TR")}
                </span>
              );
              if (button.kind === "category") {
                return (
                  <button
                    key={`${button.kind}-${button.target}-${index}`}
                    type="button"
                    onClick={() => scrollTo(button.target)}
                    className={className}
                  >
                    {label}
                  </button>
                );
              }
              if (button.kind === "link") {
                return (
                  <a
                    key={`${button.kind}-${button.href}-${index}`}
                    href={button.href}
                    className={className}
                  >
                    {label}
                  </a>
                );
              }
              return (
                <a
                  key={`${button.kind}-${index}`}
                  href={phoneHref}
                  className={className}
                >
                  {label}
                </a>
              );
            })}
          </nav>
          {restaurant.hero.footer ? (
            <p className="mt-6 text-center text-[0.65rem] uppercase tracking-[0.25em] text-white/60">
              {restaurant.hero.footer}
            </p>
          ) : null}
          {restaurant.contact.phone ? (
            <div className="mt-auto flex w-full flex-col items-center gap-2 pt-8">
              <a
                href={phoneHref}
                aria-label="İletişim için telefon numarasını ara"
                className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[12px] font-medium text-white/90 ring-1 ring-white/20 transition active:scale-[0.98]"
              >
                İletişim
              </a>
            </div>
          ) : null}
        </div>
      </section>
      <section className="relative z-10 mt-10 px-4">
        <div className="mx-auto grid max-w-5xl grid-cols-2 gap-3 sm:grid-cols-3">
          {categories.map((category) => (
            <button
              key={category.id}
              onClick={() => scrollTo(category.id)}
              className="group overflow-hidden rounded-2xl border border-primary/15 bg-card text-left shadow-[var(--shadow-soft)] transition active:scale-[0.98]"
            >
              <div className="relative aspect-[4/3] overflow-hidden">
                <Image
                  src={category.image}
                  alt={category.label}
                  fill
                  className="object-cover object-center transition duration-300 group-hover:scale-105"
                  onClick={(event) => {
                    event.stopPropagation();
                    setLightboxSrc(category.image);
                  }}
                  title="Görseli büyüt"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/55 to-transparent" />
                <span className="absolute bottom-3 left-3 font-display text-xl font-bold text-white">
                  {category.label}
                </span>
              </div>
            </button>
          ))}
        </div>
      </section>

      <nav className="sticky top-0 z-30 mt-6 border-b border-primary/15 bg-background/95 backdrop-blur">
        <div className="relative mx-auto max-w-5xl px-4 py-2">
          <button
            type="button"
            onClick={() => setCategoriesOpen((value) => !value)}
            className="mx-auto flex h-11 max-w-full items-center justify-center gap-2 rounded-full border border-primary/20 bg-card px-5 font-display text-sm font-semibold uppercase tracking-wider text-primary shadow-sm transition active:scale-[0.98]"
          >
            <span className="truncate">
              {categories.find((category) => category.id === activeCategory)?.label ?? "Kategoriler"}
            </span>
            <ChevronDown className={cn("h-4 w-4 transition", categoriesOpen && "rotate-180")} />
          </button>

          <div
            className={cn(
              "absolute left-4 right-4 top-full z-40 mt-2 max-h-[55vh] overflow-y-auto rounded-2xl border border-primary/15 bg-background/98 p-3 shadow-2xl backdrop-blur transition-all duration-300",
              categoriesOpen
                ? "translate-y-0 opacity-100"
                : "pointer-events-none -translate-y-2 opacity-0"
            )}
          >
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                {categories.map((category) => (
                  <button
                    key={category.id}
                    type="button"
                    onClick={() => {
                      scrollTo(category.id);
                      setCategoriesOpen(false);
                    }}
                    className={cn(
                      "min-h-10 rounded-full border px-3 py-2 font-display text-xs font-semibold uppercase tracking-wider transition",
                      activeCategory === category.id
                        ? "border-primary bg-primary text-primary-foreground shadow-[var(--shadow-warm)]"
                        : "border-primary/25 bg-card text-primary hover:border-primary/50",
                    )}
                  >
                    {category.label}
                  </button>
                ))}
              </div>
          </div>
        </div>
      </nav>
      <main className="mx-auto max-w-5xl space-y-10 px-4 pt-6">
        {categories.map((category) => {
          const rows = groupedProducts.get(category.id) ?? [];
          const isDrinksCategory = `${category.id} ${category.label}`.toLocaleLowerCase("tr-TR").includes("icecek")
            || `${category.id} ${category.label}`.toLocaleLowerCase("tr-TR").includes("içecek");
          const isCollapsibleCategory = category.dark || isDrinksCategory;
          return (
            <section
              id={category.id}
              key={category.id}
              ref={(node) => {
                sectionRefs.current[category.id] = node;
              }}
              className="scroll-mt-24"
            >
              <div
                className={cn(
                  "rounded-3xl p-4 shadow-[var(--shadow-soft)] sm:p-6",
                  category.dark
                    ? "bg-[#3D0F18] text-[#F5E6D3]"
                    : "border border-primary/15 bg-card",
                )}
              >
                <div className="mb-5 flex items-center gap-3">
                  <span
                    className={cn(
                      "h-px flex-1",
                      category.dark ? "bg-[#E8B4A0]/30" : "bg-primary/20",
                    )}
                  />
                  <h2
                    className={cn(
                      "font-display text-2xl font-semibold uppercase tracking-wider",
                      category.dark ? "text-[#F5E6D3]" : "text-primary",
                    )}
                  >
                    {category.label}
                  </h2>
                  <span
                    className={cn(
                      "h-px flex-1",
                      category.dark ? "bg-[#E8B4A0]/30" : "bg-primary/20",
                    )}
                  />
                </div>
                <div
                  className={
                    isCollapsibleCategory
                      ? "space-y-6"
                      : "grid grid-cols-1 gap-4 sm:grid-cols-2"
                  }
                >
                  {isCollapsibleCategory
                    ? groupProductsBySubcategory(rows).map((group) => {
                        const key = `${category.id}:${group.label}`;
                        const expanded = expandedSubcategories[key] ?? false;
                        return (
                          <section key={group.label} className="space-y-3">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedSubcategories((value) => ({
                                  ...value,
                                  [key]: !expanded,
                                }))
                              }
                              className={cn(
                                "flex w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left",
                                category.dark
                                  ? "border-[#E8B4A0]/15 bg-[#4A1620]"
                                  : "border-primary/15 bg-secondary/40"
                              )}
                            >
                              <span className={cn(
                                "font-display text-base font-bold uppercase tracking-wider",
                                category.dark ? "text-[#F5E6D3]" : "text-primary"
                              )}>
                                {group.label}
                              </span>
                              <span className={cn(
                                "flex items-center gap-2 text-xs font-bold uppercase tracking-wider",
                                category.dark ? "text-[#E8B4A0]/80" : "text-muted-foreground"
                              )}>
                                {group.products.length}
                                {expanded ? (
                                  <Minus className="h-4 w-4" />
                                ) : (
                                  <Plus className="h-4 w-4" />
                                )}
                              </span>
                            </button>
                            <div
                              className={cn(
                                "grid transition-[grid-template-rows,opacity] duration-300 ease-out",
                                expanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
                              )}
                            >
                              <div className="min-h-0 overflow-hidden">
                                <div className="space-y-3">
                                  {group.products.map((product) => (
                                    <ProductCard
                                      key={product.id}
                                      product={product}
                                      compact
                                      darkTheme={category.dark}
                                      orderEnabled={restaurant.orderingEnabled}
                                      cartQuantity={cart
                                        .filter(
                                          (item) => item.productId === product.id,
                                        )
                                        .reduce((sum, item) => sum + item.qty, 0)}
                                      onAdd={addToCart}
                                      onImageClick={(src) => setLightboxSrc(src)}
                                    />
                                  ))}
                                </div>
                              </div>
                            </div>
                          </section>
                        );
                      })
                    : rows.map((product) => (
                        <ProductCard
                          key={product.id}
                          product={product}
                          compact={false}
                          darkTheme={false}
                          orderEnabled={restaurant.orderingEnabled}
                          cartQuantity={cart
                            .filter((item) => item.productId === product.id)
                            .reduce((sum, item) => sum + item.qty, 0)}
                          onAdd={addToCart}
                          onImageClick={(src) => setLightboxSrc(src)}
                        />
                      ))}
                  {rows.length === 0 ? (
                    <p className="py-8 text-center text-sm text-muted-foreground">
                      Bu kategoride ürün yok.
                    </p>
                  ) : null}
                </div>
              </div>
            </section>
          );
        })}
      </main>

      {/* Fixed bottom area: active orders bar + cart FAB */}
      {(placedOrders.length > 0 || cartCount > 0) ? <div className="fixed inset-x-0 bottom-0 z-40 flex flex-col gap-2 bg-gradient-to-t from-background via-background to-background/80 px-4 pb-4 pt-2">
        {/* Active orders mini-bar */}
        {placedOrders.length > 0 && (
          <div className="mx-auto w-full max-w-5xl overflow-hidden rounded-2xl border border-border bg-card shadow-[var(--shadow-soft)]">
            <button
              onClick={() => setActiveOrdersExpanded((v) => !v)}
              className="flex w-full items-center justify-between px-4 py-2.5 text-sm"
            >
              <span className="flex items-center gap-2 font-semibold">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">
                  {placedOrders.reduce((s, o) => s + o.items.reduce((a, i) => a + i.qty, 0), 0)}
                </span>
                Aktif Siparişler
              </span>
              <span className="flex items-center gap-2">
                <span className="font-bold text-primary">{currency(placedOrders.reduce((s, o) => s + o.total, 0))}</span>
                <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform", activeOrdersExpanded && "rotate-180")} />
              </span>
            </button>
            {activeOrdersExpanded && (
              <div className="border-t border-border px-4 pb-3 pt-2 space-y-1.5">
                {placedOrders.map((order) => (
                  <div key={order.id} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 px-1 text-xs font-bold">
                      <span>Sipariş durumu</span>
                      <span className="rounded-full bg-primary/10 px-2 py-1 text-primary">{activeOrderStatusLabels[order.status]}</span>
                    </div>
                    {order.items.map((item, i) => {
                    const product = menuProducts.find((p) => p.id === item.productId);
                    return (
                      <div key={`${order.id}-${i}`} className="flex items-center gap-3 text-sm">
                        {product?.image ? (
                          <button
                            onClick={() => setLightboxSrc(product.image)}
                            className="relative h-9 w-9 shrink-0 overflow-hidden rounded-lg"
                          >
                            <Image src={product.image} alt={item.name} fill className="object-cover object-center" />
                          </button>
                        ) : (
                          <div className="h-9 w-9 shrink-0 rounded-lg bg-secondary" />
                        )}
                        <span className="min-w-0 flex-1 truncate">
                          <span className="mr-1.5 inline-flex h-4 w-4 items-center justify-center rounded-full bg-primary text-[9px] font-bold text-primary-foreground">{item.qty}</span>
                          {item.name}
                        </span>
                        <span className="shrink-0 font-medium text-muted-foreground">{currency(item.price * item.qty)}</span>
                      </div>
                    );
                    })}
                    {order.pending_additional_items?.length ? (
                      <div className="mt-2 rounded-xl border border-primary/20 bg-primary/5 p-2">
                        <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-primary">Onay bekleyen değişiklikler</p>
                        {order.pending_additional_items.map((item) => (
                          <div key={`${order.id}-pending-${item.id}`} className="flex items-center justify-between gap-3 text-xs">
                            <span className={cn("truncate", item.qty < 0 ? "text-destructive" : "text-primary")}>
                              {item.qty > 0 ? "+" : ""}{item.qty} {item.name}
                            </span>
                            <span className="shrink-0 font-bold">{currency(item.price * item.qty)}</span>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        {/* Cart FAB */}
        {cartCount > 0 ? (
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
        ) : null}
      </div> : null}
      {showOrderDisabledWarning ? (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-background/80 p-6 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-3xl border border-border bg-card p-6 text-center shadow-[var(--shadow-warm)]">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-destructive/10 text-destructive">
              <ShoppingBag className="h-8 w-8" />
            </div>
            <h3 className="mt-4 font-display text-xl font-bold">{restaurant.orderingEnabled ? "Sipariş Yetkisi Yok" : "Sipariş Kapalı"}</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              {restaurant.orderingEnabled ? "Bu masa için doğrulama bulunamadı. Lütfen doğru masanın QR/NFC kodunu tekrar okutun." : "Masada sipariş şu anda kapalı. Sipariş için personelden yardım isteyin."}
            </p>
            <button
              onClick={() => setShowOrderDisabledWarning(false)}
              className="mt-6 h-12 w-full rounded-xl bg-secondary font-bold text-secondary-foreground"
            >
              Tamam
            </button>
          </div>
        </div>
      ) : null}

      {/* Lightbox */}
      {lightboxSrc ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Büyütülmüş menü görseli"
          className="fixed inset-0 z-[200] flex items-center justify-center bg-black/85 backdrop-blur-sm"
          onClick={() => setLightboxSrc(null)}
        >
          <button
            type="button"
            className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white"
            onClick={() => setLightboxSrc(null)}
            aria-label="Kapat"
          >
            <X className="h-5 w-5" />
          </button>
          <div
            className="relative max-h-[90dvh] max-w-[95vw] overflow-hidden rounded-2xl shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <img src={lightboxSrc} alt="Büyütülmüş menü görseli" className="block max-h-[90dvh] max-w-[95vw] object-contain" />
          </div>
        </div>
      ) : null}

      <CartDrawer
        state={drawer}
        tableNo={tableNo}
        hasConfirmedTable={!!tableNo}
        manualTable={manualTable}
        onManualTable={setManualTable}
        onConfirmManualTable={confirmManualTable}
        cart={cart}
        total={total}
        isSubmitting={isSubmitting}
        onClose={() => setDrawer("closed")}
        onQty={changeQty}
        onRemove={removeItem}
        onSubmit={submitOrder}
        error={submitError}
        canOrder={canSubmitOrder}
        onOrderDisabled={() => setShowOrderDisabledWarning(true)}
        placedOrders={placedOrders}
        menuProducts={menuProducts}
        onAddMore={() => setDrawer("closed")}
        onImageClick={(src) => setLightboxSrc(src)}
        orderingEnabled={restaurant.orderingEnabled}
        orderNote={orderNote}
        onOrderNote={setOrderNote}
      />
    </div>
  );
}

function groupProductsBySubcategory(products: Product[]) {
  const groups = new Map<string, Product[]>();
  for (const product of products) {
    const label = product.subcategory?.trim() || "Diğer";
    groups.set(label, [...(groups.get(label) ?? []), product]);
  }
  return Array.from(groups, ([label, products]) => ({ label, products }));
}

function hasNutrition(product: Product) {
  const nutrition = product.nutrition;
  return Boolean(nutrition && (
    nutrition.calories
    || nutrition.protein
    || nutrition.fat
    || nutrition.carbohydrates
    || nutrition.fiber
  ));
}

function formatMacro(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function ProductCard({
  product,
  compact,
  darkTheme = false,
  orderEnabled = true,
  cartQuantity,
  onAdd,
  onImageClick,
}: {
  product: Product;
  compact: boolean;
  darkTheme?: boolean;
  orderEnabled?: boolean;
  cartQuantity: number;
  onImageClick: (src: string) => void;
  onAdd: (
    product: Product,
    qty: number,
    optionText?: string,
    optionPrice?: number,
  ) => void;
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
        const value =
          group.values.find((row) => row.name === single[group.key]) ??
          group.values[0];
        if (value) {
          parts.push(value.name);
          price = value.price;
        }
      }
      if (group.mode === "multi") {
        const current = multi[group.key] ?? [];
        if (group.max !== undefined && current.length !== group.max)
          return { ok: false, parts: [], price };
        if (group.max === undefined && current.length === 0)
          return { ok: false, parts: [], price };
        parts.push(current.join(" + "));
      }
    }
    return { ok: true, parts, price };
  }, [multi, product.options, product.price, single]);

  const toggleMulti = (
    group: Extract<OptionGroup, { mode: "multi" }>,
    value: string,
  ) => {
    setMulti((current) => {
      const existing = current[group.key] ?? [];
      if (existing.includes(value))
        return {
          ...current,
          [group.key]: existing.filter((row) => row !== value),
        };
      if (group.max !== undefined && existing.length >= group.max)
        return current;
      return { ...current, [group.key]: [...existing, value] };
    });
  };

  const unavailable =
    isAvailabilityDisabled(product.availability) ||
    product.stockState === "out";
  const lowStock = product.stockState === "low";

  const submit = () => {
    if (!selected.ok || unavailable) return;
    onAdd(
      product,
      qty,
      selected.parts.length ? selected.parts.join(" • ") : undefined,
      selected.price,
    );
    setQty(1);
  };

  return (
    <article
      className={cn(
        "overflow-hidden bg-card text-[#3a0e11] shadow-[var(--shadow-soft)]",
        compact ? "rounded-[20px]" : "rounded-3xl border border-border",
        unavailable && "opacity-65 grayscale",
      )}
    >
      <div className={compact ? "flex gap-4 p-4" : ""}>
        <button
          type="button"
          onClick={() => onImageClick(product.image)}
          aria-label={`${product.name} görselini büyüt`}
          className={cn(
            "relative block cursor-zoom-in overflow-hidden bg-accent text-left",
            compact
              ? "w-[100px] shrink-0 rounded-2xl aspect-[2/3]"
              : "aspect-[16/10] w-full",
          )}
        >
          <Image
            src={product.image}
            alt={product.name}
            fill
            className="object-cover object-center"
          />
          <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/45 to-transparent" />
          <span className="absolute bottom-3 left-3 rounded-full bg-white/95 px-3 py-1.5 text-lg font-black text-primary shadow-sm">
            {currency(selected.price)}
          </span>
          {unavailable ? (
            <span className="absolute right-3 top-3 rounded-full bg-destructive px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-destructive-foreground">
              Tükendi
            </span>
          ) : null}
          {!unavailable && lowStock ? (
            <span className="absolute right-3 top-3 rounded-full bg-amber-500 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-white">
              Az Kaldı
            </span>
          ) : null}
        </button>
        <div
          className={cn(
            "space-y-4",
            compact ? "flex min-w-0 flex-1 flex-col" : "p-5",
          )}
        >
          <div>
            <h3 className="font-sans text-lg font-bold leading-snug text-[#3a0e11]">
              {product.name}
            </h3>
            <p
              className={cn(
                "mt-2 leading-relaxed text-[#78534f]",
                compact ? "line-clamp-2 text-xs" : "text-sm",
              )}
            >
              {product.description}
            </p>
            {hasNutrition(product) ? (
              <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] font-semibold text-[#4f191c]">
                <span className="rounded-full bg-secondary px-2 py-1">{product.nutrition.calories} Kalori</span>
                <span className="rounded-full bg-secondary px-2 py-1">P {formatMacro(product.nutrition.protein)}g</span>
                <span className="rounded-full bg-secondary px-2 py-1">Y {formatMacro(product.nutrition.fat)}g</span>
                <span className="rounded-full bg-secondary px-2 py-1">K {formatMacro(product.nutrition.carbohydrates)}g</span>
                <span className="rounded-full bg-secondary px-2 py-1">Lif {formatMacro(product.nutrition.fiber)}g</span>
              </div>
            ) : null}
          </div>

          {product.options?.map((group) => (
            <div key={group.key} className="rounded-2xl bg-secondary/60 p-3 text-[#3a0e11]">
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-[#3a0e11]">
                {group.label}
              </p>
              <div className="flex flex-wrap gap-2">
                {group.mode === "portion"
                  ? group.values.map((value) => (
                      <button
                        key={value.name}
                        onClick={() =>
                          setSingle((current) => ({
                            ...current,
                            [group.key]: value.name,
                          }))
                        }
                        className={cn(
                          "min-h-10 rounded-full border px-3 text-sm font-medium transition",
                          single[group.key] === value.name
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-background text-[#3a0e11]",
                        )}
                      >
                        {value.name}{" "}
                        <span className="font-bold">
                          {currency(value.price)}
                        </span>
                      </button>
                    ))
                  : group.values.map((value) => {
                      const active =
                        group.mode === "single"
                          ? single[group.key] === value
                          : (multi[group.key] ?? []).includes(value);
                      const disabled =
                        group.mode === "multi" &&
                        !active &&
                        group.max !== undefined &&
                        (multi[group.key] ?? []).length >= group.max;
                      return (
                        <button
                          key={value}
                          disabled={disabled}
                          onClick={() =>
                            group.mode === "single"
                              ? setSingle((current) => ({
                                  ...current,
                                  [group.key]: value,
                                }))
                              : toggleMulti(group, value)
                          }
                          className={cn(
                            "min-h-10 rounded-full border px-3 text-sm font-medium transition disabled:opacity-40",
                            active
                              ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-background text-[#3a0e11]",
                          )}
                        >
                          {value}
                        </button>
                      );
                    })}
              </div>
            </div>
          ))}

          {orderEnabled ? <div className="mt-auto flex items-stretch gap-3">
            <div className="flex items-center gap-1 rounded-full bg-secondary p-1">
              <button
                onClick={() => setQty((value) => Math.max(1, value - 1))}
                disabled={qty <= 1}
                className="flex h-11 w-11 items-center justify-center rounded-full bg-background shadow-sm"
              >
                <Minus className="h-5 w-5 text-primary" />
              </button>
              <span className="w-8 text-center font-bold tabular-nums text-[#3a0e11]">
                {qty}
              </span>
              <button
                onClick={() => setQty((value) => value + 1)}
                className="flex h-11 w-11 items-center justify-center rounded-full bg-background shadow-sm"
              >
                <Plus className="h-5 w-5 text-primary" />
              </button>
            </div>
            <button
              onClick={submit}
              disabled={!selected.ok || unavailable}
              className="relative min-h-11 flex-1 overflow-hidden rounded-full px-4 text-sm font-bold text-primary-foreground shadow-[var(--shadow-warm)] disabled:opacity-50"
              style={{ background: "var(--gradient-warm)" }}
            >
              <span className="relative z-10 inline-flex items-center justify-center gap-2">
                <Plus className="h-4 w-4" />
                {unavailable ? "Kapalı" : "Ekle"}
              </span>
            </button>
          </div> : null}
          {orderEnabled && cartQuantity > 0 ? (
            <p className="text-center text-xs font-semibold text-[#7c1024]">
              Siparişimde {cartQuantity} adet var
            </p>
          ) : null}
        </div>
      </div>
    </article>
  );
}

function CartDrawer({
  state,
  tableNo,
  hasConfirmedTable,
  manualTable,
  cart,
  total,
  isSubmitting,
  error,
  onClose,
  onManualTable,
  onConfirmManualTable,
  onQty,
  onRemove,
  onSubmit,
  canOrder,
  onOrderDisabled,
  placedOrders,
  menuProducts,
  onAddMore,
  onImageClick,
  orderingEnabled,
  orderNote,
  onOrderNote,
}: {
  state: "closed" | "review" | "success";
  tableNo?: string;
  hasConfirmedTable: boolean;
  manualTable: string;
  cart: CartItem[];
  total: number;
  isSubmitting: boolean;
  error?: string | null;
  onClose: () => void;
  onManualTable: (value: string) => void;
  onConfirmManualTable: () => void;
  onQty: (key: string, delta: number) => void;
  onRemove: (key: string) => void;
  onSubmit: () => void;
  canOrder: boolean;
  onOrderDisabled: () => void;
  placedOrders: Order[];
  menuProducts: Product[];
  onAddMore: () => void;
  onImageClick: (src: string) => void;
  orderingEnabled: boolean;
  orderNote: string;
  onOrderNote: (value: string) => void;
}) {
  if (state === "closed") return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/45">
      <button
        className="absolute inset-0 cursor-default"
        aria-label="Kapat"
        onClick={onClose}
      />
      <div className="relative flex max-h-[calc(100dvh-1rem)] w-full flex-col overflow-hidden rounded-t-3xl bg-card shadow-2xl">
        {state === "review" ? (
          <>
            <header className="shrink-0 flex items-start justify-between px-5 pb-1 pt-5">
              <div>
                <h2 className="text-2xl font-bold tracking-tight">Siparişim</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  {cart.reduce((sum, item) => sum + item.qty, 0)} ürün
                </p>
              </div>
              <button
                onClick={onClose}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary"
              >
                <X className="h-5 w-5" />
              </button>
            </header>
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pb-4 pt-3">
              {cart.map((item) => {
                const match = item.name.match(/^(.+?) \((.+)\)$/);
                const base = match?.[1] ?? item.name;
                const variants = match?.[2]?.split(" • ") ?? [];
                const product = menuProducts.find((p) => p.id === item.productId);
                return (
                  <div
                    key={item.key}
                    className="rounded-2xl border border-border bg-card p-4 shadow-[var(--shadow-soft)]"
                  >
                    <div className="flex items-start gap-3">
                      {product?.image ? (
                        <button
                          onClick={() => onImageClick(product.image)}
                          className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl"
                        >
                          <Image src={product.image} alt={base} fill className="object-cover object-center" />
                        </button>
                      ) : null}
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <p className="break-words font-sans font-semibold leading-snug">
                          {base}
                        </p>
                        {variants.length ? (
                          <div className="flex flex-wrap gap-1.5">
                            {variants.map((variant) => (
                              <span
                                key={variant}
                                className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium text-secondary-foreground"
                              >
                                {variant}
                              </span>
                            ))}
                          </div>
                        ) : null}
                        <p className="text-xs text-muted-foreground">
                          Birim{" "}
                          <span className="font-semibold text-foreground">
                            {currency(item.price)}
                          </span>
                        </p>
                      </div>
                      <span className="whitespace-nowrap text-sm font-bold text-primary">
                        {currency(item.price * item.qty)}
                      </span>
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1 rounded-full bg-secondary p-1">
                        <button
                          onClick={() => onQty(item.key, -1)}
                          disabled={item.qty <= 1}
                          className="flex h-11 w-11 items-center justify-center rounded-full bg-background disabled:opacity-40"
                        >
                          <Minus className="h-5 w-5 text-primary" />
                        </button>
                        <span className="w-9 text-center font-bold tabular-nums">
                          {item.qty}
                        </span>
                        <button
                          onClick={() => onQty(item.key, 1)}
                          className="flex h-11 w-11 items-center justify-center rounded-full bg-primary text-primary-foreground"
                        >
                          <Plus className="h-5 w-5" />
                        </button>
                      </div>
                      <button
                        onClick={() => onRemove(item.key)}
                        className="flex h-11 w-11 items-center justify-center rounded-full bg-destructive/10 text-destructive"
                      >
                        <Trash2 className="h-5 w-5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            <footer className="shrink-0 space-y-3 border-t border-border bg-card/95 px-5 pb-4 pt-4">
              <label className="grid gap-1.5">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Sipariş Notu</span>
                <textarea
                  value={orderNote}
                  onChange={(event) => onOrderNote(event.target.value.slice(0, 500))}
                  placeholder="..."
                  rows={2}
                  className="w-full resize-none rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
                />
              </label>
              <div className="flex items-end justify-between">
                <span className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                  Toplam
                </span>
                <span className="text-3xl font-extrabold tabular-nums">
                  {currency(total)}
                </span>
              </div>
              {!hasConfirmedTable ? (
                <div className="grid gap-2 rounded-xl border border-primary/20 bg-secondary/60 p-3 text-sm">
                  <label className="grid gap-2">
                    <span className="font-semibold text-foreground">
                      Masa bilgisi bulunamadı. Masa numaranızı giriniz.
                    </span>
                    <span className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                      <span className="relative">
                        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-muted-foreground">
                          Masa:
                        </span>
                        <input
                          value={manualTable}
                          onChange={(event) =>
                            onManualTable(
                              event.target.value.replace(/[^\dA-Za-z-]/g, ""),
                            )
                          }
                          inputMode="numeric"
                          placeholder="No"
                          className="h-11 w-full rounded-xl border border-border bg-background px-3 pl-16 text-base font-bold outline-none focus:border-primary"
                        />
                      </span>
                      <button
                        type="button"
                        onClick={onConfirmManualTable}
                        disabled={!manualTable.trim()}
                        className="h-11 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-40"
                      >
                        Onayla
                      </button>
                    </span>
                  </label>
                </div>
              ) : (
                <div className="flex justify-between rounded-xl bg-secondary p-3 text-sm">
                  <span className="text-muted-foreground">Masa</span>
                  <span className="font-bold">{tableNo}</span>
                </div>
              )}
              {error ? (
                <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-center text-sm text-destructive">
                  {error}
                </div>
              ) : null}
              <button
                disabled={
                  !hasConfirmedTable || cart.length === 0 || isSubmitting
                }
                onClick={(e) => {
                  if (!canOrder) {
                    e.preventDefault();
                    onOrderDisabled();
                    return;
                  }
                  onSubmit();
                }}
                className="relative h-14 w-full overflow-hidden rounded-2xl text-base font-bold text-primary-foreground shadow-[var(--shadow-warm)] disabled:opacity-50"
                style={{ background: "var(--gradient-warm)" }}
              >
                <span className="relative z-10">
                  {isSubmitting ? "Gönderiliyor..." : "Siparişi Onayla"}
                </span>
                <span className="animate-flashlight pointer-events-none absolute inset-y-0 -left-1/3 w-1/3 skew-x-12 bg-gradient-to-r from-transparent via-white/40 to-transparent" />
              </button>
            </footer>
          </>
        ) : (
          <div className="flex flex-col">
            {/* Success header */}
            <div className="flex flex-col items-center bg-[color:var(--success)]/10 px-6 pb-6 pt-10 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[color:var(--success)] text-[color:var(--success-foreground)] shadow-[var(--shadow-warm)]">
                <Check className="h-8 w-8" strokeWidth={3} />
              </div>
              <h3 className="mt-4 text-xl font-bold">Siparişiniz alındı!</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Masa {tableNo} — mutfağa iletildi.
              </p>
            </div>

            {/* Placed orders list with images */}
            {placedOrders.length > 0 && (
              <div className="max-h-[40dvh] overflow-y-auto border-t border-border px-4 py-3 space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">Masa {tableNo} siparişleri</p>
                {placedOrders.flatMap((order) =>
                  (order.items as OrderItem[]).map((item, i) => {
                    const product = menuProducts.find((p) => p.id === item.productId);
                    return (
                      <div key={`${order.id}-${i}`} className="flex items-center gap-3 rounded-xl bg-secondary px-3 py-2 text-sm">
                        {product?.image ? (
                          <button
                            onClick={() => onImageClick(product.image)}
                            className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg"
                          >
                            <Image src={product.image} alt={item.name} fill className="object-cover object-center" />
                          </button>
                        ) : (
                          <div className="h-10 w-10 shrink-0 rounded-lg bg-card" />
                        )}
                        <span className="min-w-0 flex-1 font-medium">
                          <span className="mr-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">{item.qty}</span>
                          {item.name}
                        </span>
                        <span className="shrink-0 font-semibold tabular-nums text-muted-foreground">{currency(item.price * item.qty)}</span>
                      </div>
                    );
                  })
                )}
                <div className="flex items-center justify-between pt-1 text-sm font-bold">
                  <span>Toplam</span>
                  <span className="text-primary">{currency(placedOrders.reduce((s, o) => s + o.total, 0))}</span>
                </div>
              </div>
            )}

            {/* Actions */}
            <div className="flex flex-col gap-2 border-t border-border px-4 pb-5 pt-3">
              <button
                onClick={onAddMore}
                className="h-12 w-full rounded-xl font-bold text-primary-foreground shadow-[var(--shadow-warm)]"
                style={{ background: "var(--gradient-warm)" }}
              >
                Menüye Dön / Ekle
              </button>
              <button
                onClick={onClose}
                className="h-12 w-full rounded-xl bg-secondary font-semibold text-secondary-foreground"
              >
                Kapat
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
