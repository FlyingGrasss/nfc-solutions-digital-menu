"use client";

import Image from "next/image";
import { BarChart3, Check, ChefHat, CreditCard, History, Lock, LogOut, Minus, Plus, Settings, Trash2, Users, Wallet, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { categories, restaurant } from "@/lib/menu-data";
import type { ItemFlag, OperationLog, Order, OrderItem, OrderStatus, PaymentType, Product, StaffMember, StaffRole } from "@/lib/types";
import { cn, currency, displayTime, todayRangeIstanbul } from "@/lib/utils";

const statusMeta: Record<OrderStatus | "empty", { label: string; card: string; chip: string }> = {
  empty: { label: "Boş", card: "border-border bg-card", chip: "bg-muted text-muted-foreground" },
  new: { label: "Yeni sipariş", card: "border-[color:var(--success)] bg-[color:var(--success)]/10 ring-2 ring-[color:var(--success)]/25", chip: "bg-[color:var(--success)] text-[color:var(--success-foreground)]" },
  approved: { label: "Hazırlanıyor", card: "border-primary bg-primary/10 ring-2 ring-primary/25", chip: "bg-primary text-primary-foreground" },
  paid: { label: "Ödeme alındı", card: "border-muted-foreground/40 bg-muted/60", chip: "bg-muted-foreground/80 text-background" },
  completed: { label: "Tamamlandı", card: "border-border bg-card", chip: "bg-muted text-muted-foreground" },
  cancelled: { label: "İptal edildi", card: "border-destructive bg-destructive/10", chip: "bg-destructive text-destructive-foreground" }
};

const roleLabels: Record<StaffRole, string> = {
  admin: "Admin",
  garson: "Garson",
  kasiyer: "Kasiyer",
  mutfak: "Mutfak",
  bar: "Bar"
};

export function AdminApp({ role = "admin" }: { role?: StaffRole }) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [settings, setSettings] = useState({ total_tables: restaurant.tables.length });
  const [tab, setTab] = useState<"orders" | "adisyon" | "settings" | "logs">(
    role === "kasiyer" ? "adisyon" : role === "mutfak" || role === "bar" ? "orders" : "orders"
  );
  const [loading, setLoading] = useState(true);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);

  const station = role === "mutfak" ? "kitchen" : role === "bar" ? "bar" : undefined;

  const load = useCallback(async () => {
    const params = new URLSearchParams({ active: "1" });
    if (station) params.set("station", station);
    const [ordersResponse, settingsResponse] = await Promise.all([fetch(`/api/orders?${params.toString()}`), fetch("/api/settings")]);
    const ordersJson = (await ordersResponse.json()) as { orders: Order[] };
    const settingsJson = (await settingsResponse.json()) as { settings: { total_tables: number } };
    setOrders(ordersJson.orders);
    setSettings(settingsJson.settings);
    setLoading(false);
  }, [station]);

  useEffect(() => {
    load();
    const source = new EventSource("/api/orders/events");
    source.addEventListener("orders", () => load());
    source.addEventListener("settings", () => load());
    const interval = window.setInterval(load, 20000);
    return () => {
      source.close();
      window.clearInterval(interval);
    };
  }, [load]);

  const tables = Array.from({ length: settings.total_tables }, (_, index) => String(index + 1));
  const activeByTable = useMemo(() => {
    const map = new Map<string, Order>();
    for (const order of orders) {
      if (!map.has(order.table_no)) map.set(order.table_no, order);
    }
    return map;
  }, [orders]);

  const selectedOrder = orders.find((order) => order.id === selectedOrderId) ?? null;

  const updateOrder = async (id: string, body: unknown) => {
    await fetch(`/api/orders/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    await load();
  };

  const mutateItem = async (orderId: string, itemId: string, action: string, flag?: ItemFlag | null) => {
    await fetch(`/api/orders/${orderId}/items`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ itemId, action, flag })
    });
    await load();
  };

  const payment = async (order: Order, type: PaymentType, amount?: number) => {
    const paid = order.payments.reduce((sum, row) => sum + Number(row.amount), 0);
    const remaining = Math.max(0, Number((order.total - paid).toFixed(2)));
    const value = amount ?? Number(window.prompt("Ödeme tutarı", String(remaining)) ?? "0");
    if (!Number.isFinite(value) || value <= 0 || value > remaining + 0.001) return;
    await updateOrder(order.id, { payment: { type, amount: value } });
  };

  const logout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  };

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-primary/15 bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <div className="h-12 w-12 overflow-hidden rounded-full bg-white p-1.5 shadow-[var(--shadow-soft)]">
            <Image src={restaurant.logo} alt={restaurant.name} width={48} height={48} className="h-full w-full object-contain" />
          </div>
          <div className="min-w-0">
            <p className="font-display text-xl font-bold leading-tight text-primary">{restaurant.name}</p>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{roleLabels[role]} paneli</p>
          </div>
          <div className="ml-auto hidden items-center gap-2 sm:flex">
            {role !== "mutfak" && role !== "bar" ? (
              <>
                <TabButton active={tab === "orders"} onClick={() => setTab("orders")} icon={<ChefHat className="h-4 w-4" />} label="Siparişler" />
                <TabButton active={tab === "adisyon"} onClick={() => setTab("adisyon")} icon={<BarChart3 className="h-4 w-4" />} label="Adisyon" />
              </>
            ) : null}
            {role === "admin" ? (
              <>
                <TabButton active={tab === "settings"} onClick={() => setTab("settings")} icon={<Settings className="h-4 w-4" />} label="Ayarlar" />
                <TabButton active={tab === "logs"} onClick={() => setTab("logs")} icon={<History className="h-4 w-4" />} label="Geçmiş" />
              </>
            ) : null}
            <a href="/" className="rounded-full bg-secondary px-4 py-2 text-sm font-bold text-foreground transition hover:bg-secondary/80">
              Menü
            </a>
            <button onClick={logout} className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary" aria-label="Çıkış">
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="no-scrollbar flex gap-2 overflow-x-auto px-4 pb-3 sm:hidden">
          <TabButton active={tab === "orders"} onClick={() => setTab("orders")} icon={<ChefHat className="h-4 w-4" />} label="Siparişler" />
          {role !== "mutfak" && role !== "bar" ? <TabButton active={tab === "adisyon"} onClick={() => setTab("adisyon")} icon={<BarChart3 className="h-4 w-4" />} label="Adisyon" /> : null}
          {role === "admin" ? <TabButton active={tab === "settings"} onClick={() => setTab("settings")} icon={<Settings className="h-4 w-4" />} label="Ayarlar" /> : null}
          {role === "admin" ? <TabButton active={tab === "logs"} onClick={() => setTab("logs")} icon={<History className="h-4 w-4" />} label="Geçmiş" /> : null}
        </div>
      </header>

      {tab === "orders" ? (
        <main className="mx-auto max-w-6xl px-4 py-5">
          {station ? (
            <StationOrders orders={orders} station={station} loading={loading} onApprove={(id) => updateOrder(id, { status: "approved" })} />
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
              {tables.map((table) => {
                const order = activeByTable.get(table);
                const meta = statusMeta[order?.status ?? "empty"];
                return (
                  <button
                    key={table}
                    onClick={() => order && setSelectedOrderId(order.id)}
                    className={cn("min-h-32 rounded-3xl border p-4 text-left shadow-[var(--shadow-soft)] transition active:scale-[0.98]", meta.card, order?.status === "new" && "animate-order-pulse")}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Masa</p>
                        <p className="font-display text-4xl font-bold text-primary">{table}</p>
                      </div>
                      <span className={cn("rounded-full px-2 py-1 text-[10px] font-bold uppercase tracking-wider", meta.chip)}>{meta.label}</span>
                    </div>
                    {order ? (
                      <div className="mt-4 space-y-1">
                        <p className="truncate text-sm font-semibold">{order.items.slice(0, 2).map((item) => `${item.qty}x ${baseName(item.name)}`).join(", ")}</p>
                        <p className="text-xs text-muted-foreground">{displayTime(order.created_at)} · {currency(order.total)}</p>
                      </div>
                    ) : (
                      <p className="mt-4 text-xs text-muted-foreground">Aktif sipariş yok</p>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </main>
      ) : null}

      {tab === "adisyon" ? <RegisterView role={role} /> : null}
      {tab === "settings" && role === "admin" ? <SettingsView settings={settings} onSettings={setSettings} /> : null}
      {tab === "logs" && role === "admin" ? <LogsView /> : null}

      {selectedOrder ? (
        <OrderSheet
          order={selectedOrder}
          onClose={() => setSelectedOrderId(null)}
          onStatus={(status) => updateOrder(selectedOrder.id, { status })}
          onPayment={(type) => payment(selectedOrder, type)}
          onItem={mutateItem}
        />
      ) : null}
    </div>
  );
}

function TabButton({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-sm font-bold transition",
        active ? "bg-primary text-primary-foreground shadow-[var(--shadow-warm)]" : "bg-secondary text-foreground hover:bg-secondary/80"
      )}
    >
      {icon}
      {label}
    </button>
  );
}

function StationOrders({ orders, station, loading, onApprove }: { orders: Order[]; station: "kitchen" | "bar"; loading: boolean; onApprove: (id: string) => void }) {
  const title = station === "kitchen" ? "Mutfak Fişleri" : "Bar Fişleri";
  return (
    <div className="space-y-4">
      <h1 className="font-display text-3xl font-bold text-primary">{title}</h1>
      {loading ? <p className="text-sm text-muted-foreground">Yükleniyor...</p> : null}
      <div className="grid gap-3 md:grid-cols-2">
        {orders.map((order) => {
          const items = order.items.filter((item) => item.station === station);
          if (!items.length) return null;
          return (
            <article key={order.id} className="rounded-3xl border border-border bg-card p-4 shadow-[var(--shadow-soft)]">
              <header className="mb-3 flex items-center justify-between">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Masa</p>
                  <p className="font-display text-4xl font-bold text-primary">{order.table_no}</p>
                </div>
                <span className={cn("rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wider", statusMeta[order.status].chip)}>{statusMeta[order.status].label}</span>
              </header>
              <ul className="divide-y divide-border/70">
                {items.map((item) => (
                  <li key={item.id} className="flex items-start gap-3 py-3">
                    <span className="flex h-8 min-w-8 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">{item.qty}</span>
                    <div className="min-w-0">
                      <p className="font-semibold leading-snug">{baseName(item.name)}</p>
                      {variants(item.name).length ? <p className="text-xs text-muted-foreground">{variants(item.name).join(", ")}</p> : null}
                    </div>
                  </li>
                ))}
              </ul>
              {order.status === "new" ? (
                <button onClick={() => onApprove(order.id)} className="mt-4 h-11 w-full rounded-xl bg-primary text-sm font-bold text-primary-foreground">
                  Hazırlanıyor Yap
                </button>
              ) : null}
            </article>
          );
        })}
      </div>
    </div>
  );
}

function OrderSheet({
  order,
  onClose,
  onStatus,
  onPayment,
  onItem
}: {
  order: Order;
  onClose: () => void;
  onStatus: (status: OrderStatus) => void;
  onPayment: (type: PaymentType) => void;
  onItem: (orderId: string, itemId: string, action: string, flag?: ItemFlag | null) => void;
}) {
  const paid = order.payments.reduce((sum, row) => sum + Number(row.amount), 0);
  const remaining = Math.max(0, Number((order.total - paid).toFixed(2)));
  const pending = order.pending_additional_items ?? [];
  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/45 sm:items-center sm:justify-center">
      <button className="absolute inset-0 cursor-default" onClick={onClose} aria-label="Kapat" />
      <article className="relative max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-card shadow-2xl sm:max-w-2xl sm:rounded-3xl">
        <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-border bg-card/95 px-5 py-4 backdrop-blur">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Masa</p>
            <p className="font-display text-4xl font-bold text-primary">{order.table_no}</p>
          </div>
          <div className="min-w-0 flex-1">
            <span className={cn("inline-flex rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wider", statusMeta[order.status].chip)}>{statusMeta[order.status].label}</span>
            <p className="mt-1 text-xs text-muted-foreground">{displayTime(order.created_at)} · {order.items.reduce((sum, item) => sum + item.qty, 0)} ürün</p>
          </div>
          <button onClick={onClose} className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary">
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="space-y-4 p-5">
          {pending.length ? (
            <section className="rounded-2xl border border-[color:var(--success)]/30 bg-[color:var(--success)]/10 p-4">
              <h3 className="mb-3 text-sm font-bold uppercase tracking-wider text-[color:var(--success)]">Onay Bekleyen Ek Sipariş</h3>
              <ItemList items={pending} readonly />
              <button onClick={() => onStatus("approved")} className="mt-3 h-11 w-full rounded-xl bg-[color:var(--success)] text-sm font-bold text-[color:var(--success-foreground)]">
                Ek Siparişi Onayla
              </button>
            </section>
          ) : null}

          <section>
            <h3 className="mb-3 text-sm font-bold uppercase tracking-wider text-muted-foreground">Ürünler</h3>
            <ItemList items={order.items} orderId={order.id} onItem={onItem} />
          </section>

          <section className="grid gap-2 rounded-2xl bg-secondary/50 p-4 text-sm">
            <div className="flex justify-between">
              <span className="font-semibold uppercase tracking-wider text-muted-foreground">Toplam</span>
              <span className="font-extrabold">{currency(order.total)}</span>
            </div>
            <div className="flex justify-between text-[color:var(--success)]">
              <span className="font-semibold uppercase tracking-wider">Ödenen</span>
              <span className="font-extrabold">{currency(paid)}</span>
            </div>
            <div className="flex justify-between text-destructive">
              <span className="font-semibold uppercase tracking-wider">Kalan</span>
              <span className="font-extrabold">{currency(remaining)}</span>
            </div>
          </section>

          <div className="grid grid-cols-2 gap-2">
            {order.status === "new" ? <ActionButton icon={<Check className="h-4 w-4" />} label="Onayla" onClick={() => onStatus("approved")} className="bg-primary text-primary-foreground" /> : null}
            <ActionButton icon={<Wallet className="h-4 w-4" />} label="Nakit" onClick={() => onPayment("cash")} className="bg-[color:var(--success)] text-[color:var(--success-foreground)]" disabled={remaining <= 0} />
            <ActionButton icon={<CreditCard className="h-4 w-4" />} label="Kart" onClick={() => onPayment("card")} className="bg-primary text-primary-foreground" disabled={remaining <= 0} />
            <ActionButton icon={<Lock className="h-4 w-4" />} label="Masayı Kapat" onClick={() => onStatus("completed")} className="bg-secondary text-foreground" />
            <ActionButton icon={<X className="h-4 w-4" />} label="İptal" onClick={() => onStatus("cancelled")} className="bg-destructive text-destructive-foreground" />
          </div>
        </div>
      </article>
    </div>
  );
}

function ItemList({
  items,
  orderId,
  readonly,
  onItem
}: {
  items: OrderItem[];
  orderId?: string;
  readonly?: boolean;
  onItem?: (orderId: string, itemId: string, action: string, flag?: ItemFlag | null) => void;
}) {
  return (
    <ul className="divide-y divide-border rounded-2xl border border-border bg-background">
      {items.map((item) => (
        <li key={item.id} className={cn("p-3", item.flag && "opacity-70")}>
          <div className="flex items-start gap-3">
            <span className="flex h-8 min-w-8 items-center justify-center rounded-full bg-secondary text-sm font-bold">{item.qty}</span>
            <div className="min-w-0 flex-1">
              <p className={cn("font-semibold leading-snug", item.flag && "line-through")}>{baseName(item.name)}</p>
              {variants(item.name).length ? <p className="text-xs text-muted-foreground">{variants(item.name).join(", ")}</p> : null}
              {item.flag ? <span className="mt-1 inline-flex rounded-full bg-muted px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{item.flag}</span> : null}
            </div>
            <span className="shrink-0 font-bold text-primary">{currency(item.price * item.qty)}</span>
          </div>
          {!readonly && orderId && onItem ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <SmallButton onClick={() => onItem(orderId, item.id, "dec")} icon={<Minus className="h-3.5 w-3.5" />} label="Azalt" />
              <SmallButton onClick={() => onItem(orderId, item.id, "inc")} icon={<Plus className="h-3.5 w-3.5" />} label="Artır" />
              <SmallButton onClick={() => onItem(orderId, item.id, "flag", item.flag === "ikram" ? null : "ikram")} label="İkram" />
              <SmallButton onClick={() => onItem(orderId, item.id, "flag", item.flag === "iptal" ? null : "iptal")} label="İptal" />
              <SmallButton onClick={() => onItem(orderId, item.id, "flag", item.flag === "zayi" ? null : "zayi")} label="Zayi" />
              <SmallButton onClick={() => onItem(orderId, item.id, "delete")} icon={<Trash2 className="h-3.5 w-3.5" />} label="Sil" danger />
            </div>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function ActionButton({ icon, label, onClick, className, disabled }: { icon: React.ReactNode; label: string; onClick: () => void; className: string; disabled?: boolean }) {
  return (
    <button onClick={onClick} disabled={disabled} className={cn("flex min-h-12 items-center justify-center gap-2 rounded-xl px-3 text-sm font-bold transition active:scale-[0.98] disabled:opacity-40", className)}>
      {icon}
      {label}
    </button>
  );
}

function SmallButton({ icon, label, onClick, danger }: { icon?: React.ReactNode; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button onClick={onClick} className={cn("inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[11px] font-bold", danger ? "bg-destructive/10 text-destructive" : "bg-secondary text-foreground")}>
      {icon}
      {label}
    </button>
  );
}

function RegisterView({ role }: { role: StaffRole }) {
  const [dayOffset, setDayOffset] = useState(0);
  const [orders, setOrders] = useState<Order[]>([]);
  const [closure, setClosure] = useState<{ closed_at: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const range = useMemo(() => todayRangeIstanbul(dayOffset), [dayOffset]);

  const load = useCallback(async () => {
    setLoading(true);
    const [ordersResponse, closureResponse] = await Promise.all([
      fetch(`/api/orders?startIso=${encodeURIComponent(range.startIso)}&endIso=${encodeURIComponent(range.endIso)}`),
      fetch(`/api/day-closures?date=${encodeURIComponent(range.date)}`)
    ]);
    setOrders(((await ordersResponse.json()) as { orders: Order[] }).orders);
    setClosure(((await closureResponse.json()) as { closure: { closed_at: string } | null }).closure);
    setLoading(false);
  }, [range.date, range.endIso, range.startIso]);

  useEffect(() => {
    load();
  }, [load]);

  const closedOrders = orders.filter((order) => order.status === "completed" || order.status === "paid");
  const revenue = closedOrders.reduce((sum, order) => sum + Number(order.total), 0);
  const cash = orders.flatMap((order) => order.payments).filter((payment) => payment.type === "cash").reduce((sum, payment) => sum + payment.amount, 0);
  const card = orders.flatMap((order) => order.payments).filter((payment) => payment.type === "card").reduce((sum, payment) => sum + payment.amount, 0);
  const cancelled = orders.filter((order) => order.status === "cancelled").length;

  const closeRegister = async () => {
    if (!window.confirm(`${range.label} için kasayı kapatmak istiyor musunuz?`)) return;
    await fetch("/api/day-closures", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ date: range.date })
    });
    await load();
  };

  return (
    <main className="mx-auto max-w-6xl space-y-5 px-4 py-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button onClick={() => setDayOffset((value) => value - 1)} className="flex h-9 w-9 items-center justify-center rounded-full bg-secondary">‹</button>
          <div className="px-2">
            <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Adisyon</p>
            <p className="font-bold tabular-nums">{range.label}</p>
            {closure ? <p className="text-[10px] font-semibold text-muted-foreground">Kapatıldı {displayTime(closure.closed_at)}</p> : null}
          </div>
          <button onClick={() => setDayOffset((value) => Math.min(0, value + 1))} disabled={dayOffset === 0} className="flex h-9 w-9 items-center justify-center rounded-full bg-secondary disabled:opacity-40">›</button>
        </div>
        {role === "admin" || role === "kasiyer" ? (
          <button onClick={closeRegister} disabled={!!closure} className="rounded-full bg-destructive px-5 py-2.5 text-sm font-bold text-destructive-foreground disabled:opacity-50">
            {closure ? "Kasa Kapatıldı" : "Kasayı Kapat"}
          </button>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Metric label="Günlük Ciro" value={currency(revenue)} />
        <Metric label="Toplam Sipariş" value={String(orders.length)} />
        <Metric label="Nakit" value={currency(cash)} />
        <Metric label="Kart" value={currency(card)} />
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Metric label="Tamamlanan" value={String(closedOrders.length)} />
        <Metric label="İptal" value={String(cancelled)} danger />
        <Metric label="Ortalama" value={currency(closedOrders.length ? revenue / closedOrders.length : 0)} />
        <Metric label="Kayıt" value={loading ? "..." : String(orders.length)} />
      </div>

      <section className="overflow-hidden rounded-3xl border border-border bg-card shadow-[var(--shadow-soft)]">
        <header className="flex items-center gap-2 border-b border-border px-5 py-3">
          <BarChart3 className="h-4 w-4 text-muted-foreground" />
          <h2 className="text-sm font-bold uppercase tracking-wider">Günün siparişleri</h2>
          <span className="ml-auto text-xs text-muted-foreground">{orders.length} kayıt</span>
        </header>
        {orders.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted-foreground">Bu gün için kayıt yok.</p>
        ) : (
          <ul className="divide-y divide-border">
            {orders.map((order) => (
              <li key={order.id} className="flex items-center gap-3 px-5 py-3 text-sm">
                <div className="w-14 shrink-0 text-center">
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Masa</p>
                  <p className="text-lg font-extrabold">{order.table_no}</p>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{order.items.slice(0, 2).map((item) => `${item.qty}x ${baseName(item.name)}`).join(", ")}</p>
                  <p className="truncate text-xs text-muted-foreground">{displayTime(order.created_at)} · {order.items.reduce((sum, item) => sum + item.qty, 0)} ürün</p>
                </div>
                <span className={cn("hidden rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider sm:inline-flex", statusMeta[order.status].chip)}>{statusMeta[order.status].label}</span>
                <span className={cn("shrink-0 font-extrabold", order.status === "cancelled" && "text-muted-foreground line-through")}>{currency(order.total)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}

function Metric({ label, value, danger }: { label: string; value: string; danger?: boolean }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-[var(--shadow-soft)]">
      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className={cn("mt-2 truncate text-2xl font-extrabold tabular-nums", danger && "text-destructive")}>{value}</p>
    </div>
  );
}

function SettingsView({ settings, onSettings }: { settings: { total_tables: number }; onSettings: (settings: { total_tables: number }) => void }) {
  const [totalTables, setTotalTables] = useState(settings.total_tables);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [newStaff, setNewStaff] = useState({ name: "", password: "", role: "garson" as StaffRole });

  const load = useCallback(async () => {
    const [staffResponse, productsResponse] = await Promise.all([fetch("/api/staff"), fetch("/api/products")]);
    setStaff(((await staffResponse.json()) as { staff: StaffMember[] }).staff);
    setProducts(((await productsResponse.json()) as { products: Product[] }).products);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const saveTables = async () => {
    const response = await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ total_tables: totalTables })
    });
    onSettings(((await response.json()) as { settings: { total_tables: number } }).settings);
  };

  const add = async () => {
    if (!newStaff.name.trim() || !newStaff.password) return;
    await fetch("/api/staff", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newStaff)
    });
    setNewStaff({ name: "", password: "", role: "garson" });
    await load();
  };

  const remove = async (id: string) => {
    await fetch(`/api/staff?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    await load();
  };

  const station = async (id: string, value: Product["station"]) => {
    await fetch("/api/products", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, station: value })
    });
    await load();
  };

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-5">
      <section className="rounded-3xl border border-border bg-card p-5 shadow-[var(--shadow-soft)]">
        <h2 className="text-xl font-bold">Restoran Ayarları</h2>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="grid gap-1">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Masa Sayısı</span>
            <input value={totalTables} onChange={(event) => setTotalTables(Number(event.target.value))} type="number" min={1} max={200} className="h-11 w-32 rounded-xl border border-border bg-background px-3 font-bold" />
          </label>
          <button onClick={saveTables} className="h-11 rounded-xl bg-primary px-5 text-sm font-bold text-primary-foreground">Kaydet</button>
        </div>
      </section>

      <section className="rounded-3xl border border-border bg-card p-5 shadow-[var(--shadow-soft)]">
        <div className="mb-4 flex items-center gap-2">
          <Users className="h-5 w-5 text-primary" />
          <h2 className="text-xl font-bold">Personel</h2>
        </div>
        <div className="grid gap-2 sm:grid-cols-[1fr_1fr_160px_auto]">
          <input value={newStaff.name} onChange={(event) => setNewStaff((value) => ({ ...value, name: event.target.value }))} placeholder="Ad" className="h-11 rounded-xl border border-border bg-background px-3" />
          <input value={newStaff.password} onChange={(event) => setNewStaff((value) => ({ ...value, password: event.target.value }))} placeholder="Şifre" type="password" className="h-11 rounded-xl border border-border bg-background px-3" />
          <select value={newStaff.role} onChange={(event) => setNewStaff((value) => ({ ...value, role: event.target.value as StaffRole }))} className="h-11 rounded-xl border border-border bg-background px-3">
            {Object.entries(roleLabels).filter(([role]) => role !== "admin").map(([role, label]) => <option key={role} value={role}>{label}</option>)}
          </select>
          <button onClick={add} className="h-11 rounded-xl bg-primary px-5 text-sm font-bold text-primary-foreground">Ekle</button>
        </div>
        <ul className="mt-4 divide-y divide-border rounded-2xl border border-border">
          {staff.map((member) => (
            <li key={member.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <div>
                <p className="font-bold">{member.name}</p>
                <p className="text-xs uppercase tracking-wider text-muted-foreground">{roleLabels[member.role]}</p>
              </div>
              {member.role !== "admin" ? <button onClick={() => remove(member.id)} className="rounded-lg p-2 text-destructive hover:bg-destructive/10"><Trash2 className="h-4 w-4" /></button> : null}
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-3xl border border-border bg-card p-5 shadow-[var(--shadow-soft)]">
        <h2 className="text-xl font-bold">Mutfak / Bar Eşleme</h2>
        <div className="mt-4 space-y-4">
          {categories.map((category) => {
            const rows = products.filter((product) => product.category === category.id);
            if (!rows.length) return null;
            return (
              <div key={category.id}>
                <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">{category.label}</h3>
                <ul className="divide-y divide-border rounded-2xl border border-border">
                  {rows.map((product) => (
                    <li key={product.id} className="flex items-center justify-between gap-2 px-4 py-2.5">
                      <span className="truncate font-medium">{product.name}</span>
                      <div className="flex shrink-0 gap-1.5">
                        {[
                          { value: null, label: "-" },
                          { value: "kitchen" as const, label: "Mutfak" },
                          { value: "bar" as const, label: "Bar" }
                        ].map((item) => (
                          <button
                            key={item.label}
                            onClick={() => station(product.id, item.value)}
                            className={cn("rounded-lg px-2.5 py-1.5 text-[11px] font-bold", product.station === item.value ? "bg-primary text-primary-foreground" : "bg-secondary text-foreground")}
                          >
                            {item.label}
                          </button>
                        ))}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </section>
    </main>
  );
}

function LogsView() {
  const [logs, setLogs] = useState<OperationLog[]>([]);
  useEffect(() => {
    fetch("/api/logs").then((response) => response.json()).then((json: { logs: OperationLog[] }) => setLogs(json.logs));
  }, []);
  return (
    <main className="mx-auto max-w-3xl px-4 py-5">
      <h2 className="mb-4 font-display text-2xl font-bold uppercase tracking-wider text-primary">İşlem Geçmişi</h2>
      <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
        {logs.map((log) => (
          <li key={log.id} className="flex items-center gap-3 px-4 py-3 text-sm">
            <span className="w-20 shrink-0 text-xs text-muted-foreground">{displayTime(log.created_at)}</span>
            <span className="w-16 shrink-0 font-display text-primary">{log.table_no ? `Masa ${log.table_no}` : ""}</span>
            <span className="min-w-0 flex-1 truncate">{log.action_type}</span>
            {log.amount != null ? <span className="font-bold text-primary">{currency(log.amount)}</span> : null}
          </li>
        ))}
      </ul>
    </main>
  );
}

function baseName(name: string) {
  return name.match(/^(.+?) \((.+)\)$/)?.[1] ?? name;
}

function variants(name: string) {
  return name.match(/^(.+?) \((.+)\)$/)?.[2]?.split(" • ") ?? [];
}
