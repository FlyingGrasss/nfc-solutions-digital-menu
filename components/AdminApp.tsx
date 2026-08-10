"use client";

import Image from "next/image";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "react-hot-toast";
import { ArrowRightLeft, BarChart3, Check, ChefHat, CreditCard, Download, History, Link2, Loader2, Lock, LogOut, Minus, Package, Pencil, Plus, Settings, Trash2, Unlink, Upload, Users, Wallet, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { categories, restaurant } from "@/lib/menu-data";
import type { Expense, ExpenseCategory, ExpensePaymentType, HeroButton, ItemFlag, OperationLog, Order, OrderItem, OrderStatus, PaymentType, Product, ProductAvailability, RestaurantConfig, StaffMember, StaffRole, StockCategory, StockItem, TableGroup } from "@/lib/types";
import { cn, currency, displayTime, isAvailabilityDisabled, productKey, todayRangeIstanbul } from "@/lib/utils";
import ExpenseScanModal from "@/components/ExpenseScanModal";

const statusMeta: Record<OrderStatus | "empty", { label: string; card: string; chip: string }> = {
  empty: { label: "Boş", card: "border-border bg-card", chip: "bg-muted text-muted-foreground" },
  new: { label: "Yeni sipariş", card: "border-[color:var(--success)] bg-[color:var(--success)]/10 ring-2 ring-[color:var(--success)]/25", chip: "bg-[color:var(--success)] text-[color:var(--success-foreground)]" },
  approved: { label: "Hazırlanıyor", card: "border-primary bg-primary/10 ring-2 ring-primary/25", chip: "bg-primary text-primary-foreground" },
  ready: { label: "Mutfakta hazır", card: "border-sky-500/60 bg-sky-500/10 ring-2 ring-sky-500/20", chip: "bg-sky-500 text-white" },
  served: { label: "Servis edildi", card: "border-amber-500/50 bg-amber-500/10 ring-2 ring-amber-500/20", chip: "bg-amber-500 text-white" },
  paid: { label: "Ödeme alındı", card: "border-muted-foreground/40 bg-muted/60", chip: "bg-muted-foreground/80 text-background" },
  completed: { label: "Ödeme Alındı", card: "border-border bg-card", chip: "bg-muted text-muted-foreground" },
  cancelled: { label: "İptal edildi", card: "border-destructive bg-destructive/10", chip: "bg-destructive text-destructive-foreground" }
};

const editableOrderStatuses: OrderStatus[] = ["new", "approved", "ready", "served", "paid", "completed", "cancelled"];

const roleLabels: Record<StaffRole, string> = {
  admin: "Admin",
  garson: "Garson",
  kasiyer: "Kasiyer",
  mutfak: "Mutfak",
  bar: "Bar"
};

type GroupedOrderView = {
  group: TableGroup;
  order: Order;
  memberOrderIds: string[];
};

type ServiceTarget = {
  table_no: string;
  title: string;
};

const confirmedOrderStatuses: OrderStatus[] = ["approved", "ready", "served"];

function sameClientOrderItem(left: OrderItem, right: OrderItem) {
  return left.productId === right.productId && left.name === right.name && left.price === right.price && (left.flag ?? null) === (right.flag ?? null);
}

function mergeClientPendingItems(existing: OrderItem[], changes: OrderItem[]) {
  const merged = existing.map((item) => ({ ...item }));
  for (const change of changes) {
    const current = merged.find((item) => sameClientOrderItem(item, change));
    if (current) {
      current.qty += change.qty;
      if (current.qty === 0) merged.splice(merged.indexOf(current), 1);
    } else if (change.qty !== 0) {
      merged.push({ ...change });
    }
  }
  return merged;
}

function applyClientPendingItems(items: OrderItem[], changes: OrderItem[]) {
  const applied = items.map((item) => ({ ...item }));
  for (const change of changes) {
    const current = applied.find((item) => sameClientOrderItem(item, change));
    if (current) {
      current.qty += change.qty;
      if (current.qty <= 0) applied.splice(applied.indexOf(current), 1);
    } else if (change.qty > 0) {
      applied.push({ ...change });
    }
  }
  return applied;
}

function clientOrderTotal(items: OrderItem[]) {
  return Number(items.reduce((sum, item) => sum + (item.flag ? 0 : item.price * item.qty), 0).toFixed(2));
}

type PaymentRequest = {
  mode: "order" | "group";
  type: PaymentType;
  title: string;
  max: number;
  amount: string;
  splitAmounts: string[];
  orderId?: string;
  memberOrderIds?: string[];
};

type ProductForm = {
  id: string;
  name: string;
  category: string;
  subcategory: string;
  description: string;
  price: string;
  image: string;
  station: "" | "kitchen" | "bar";
  nutrition: {
    calories: string;
    protein: string;
    fat: string;
    carbohydrates: string;
    fiber: string;
  };
};

type DeletedOrderToast = {
  orders: Order[];
};

type EditableHeroButton = {
  label: string;
  kind: HeroButton["kind"];
  target: string;
  href: string;
  variant: "primary" | "secondary";
};

type RestaurantForm = {
  name: string;
  logo: string;
  logoAlt: string;
  heroVideo: string;
  phone: string;
  landingHeading: string;
  metaDescription: string;
  orderingEnabled: boolean;
  secureOrdering: boolean;
  tableTokenDurationMinutes: string;
  hero: {
    eyebrow: string;
    footer: string;
    backgroundImage: string;
    buttons: EditableHeroButton[];
  };
};

const emptyProductForm = (availableCategories = categories): ProductForm => ({
  id: "",
  name: "",
  category: availableCategories[0]?.id ?? "",
  subcategory: "",
  description: "",
  price: "",
  image: "",
  station: "",
  nutrition: {
    calories: "",
    protein: "",
    fat: "",
    carbohydrates: "",
    fiber: ""
  }
});

const toEditableHeroButton = (button?: HeroButton): EditableHeroButton => ({
  label: button?.label ?? "",
  kind: button?.kind ?? "category",
  target: button?.kind === "category" ? button.target : "",
  href: button?.kind === "link" ? button.href : "",
  variant: button?.variant ?? "primary"
});

const restaurantFormFromConfig = (config: RestaurantConfig): RestaurantForm => ({
  name: config.restaurant.name,
  logo: config.restaurant.logo,
  logoAlt: config.restaurant.logoAlt,
  heroVideo: config.restaurant.heroVideo,
  phone: config.restaurant.contact.phone,
  landingHeading: config.restaurant.landing.heading,
  metaDescription: config.restaurant.metaDescription,
  orderingEnabled: config.restaurant.orderingEnabled,
  secureOrdering: config.restaurant.secureOrdering,
  tableTokenDurationMinutes: String(config.restaurant.tableTokenDurationMinutes),
  hero: {
    eyebrow: config.restaurant.hero.eyebrow,
    footer: config.restaurant.hero.footer,
    backgroundImage: config.restaurant.hero.backgroundImage ?? "",
    buttons: [0, 1, 2].map((index) => toEditableHeroButton(config.restaurant.hero.buttons[index]))
  }
});

type AdminSnapshot = {
  orders: Order[];
  settings: { total_tables: number };
  tableGroups: TableGroup[];
  products: Product[];
};

export function AdminApp({ role = "admin", restaurantSlug = restaurant.slug, initialSnapshot, initialConfig }: { role?: StaffRole; restaurantSlug?: string; initialSnapshot?: AdminSnapshot; initialConfig?: RestaurantConfig }) {
  const queryClient = useQueryClient();
  const adminRestaurant = initialConfig?.restaurant ?? restaurant;
  const adminCategories = initialConfig?.categories ?? categories;
  const [tab, setTab] = useState<"orders" | "kitchen" | "adisyon" | "expenses" | "stock" | "settings" | "logs">(
    role === "kasiyer" ? "orders" : role === "mutfak" || role === "bar" ? "orders" : "orders"
  );
  const [orderSort, setOrderSort] = useState<"table" | "last-new" | "first-new">("table");
  const [tableFilter, setTableFilter] = useState("");
  const hashReady = useRef(false);
  const station = role === "mutfak" ? "kitchen" : role === "bar" ? "bar" : undefined;
  const adminApi = (path: string) => `${path}${path.includes("?") ? "&" : "?"}restaurant=${encodeURIComponent(restaurantSlug)}`;
  const snapshotKey = ["admin-snapshot", restaurantSlug, station ?? "all"] as const;
  const snapshotQuery = useQuery<AdminSnapshot>({
    queryKey: snapshotKey,
    initialData: initialSnapshot,
    initialDataUpdatedAt: initialSnapshot ? Date.now() : undefined,
    queryFn: async () => {
      const params = new URLSearchParams({ active: "1", restaurant: restaurantSlug });
      if (station) params.set("station", station);
      const [ordersResponse, settingsResponse, groupsResponse, productsResponse] = await Promise.all([
        fetch(`/api/orders?${params.toString()}`),
        fetch(adminApi("/api/settings")),
        fetch(adminApi("/api/table-groups")),
        fetch(adminApi("/api/products"))
      ]);
      if (![ordersResponse, settingsResponse, groupsResponse, productsResponse].every((response) => response.ok)) throw new Error("Yönetim verileri alınamadı.");
      const [ordersJson, settingsJson, groupsJson, productsJson] = await Promise.all([
        ordersResponse.json() as Promise<{ orders: Order[] }>,
        settingsResponse.json() as Promise<{ settings: { total_tables: number } }>,
        groupsResponse.json() as Promise<{ groups: TableGroup[] }>,
        productsResponse.json() as Promise<{ products: Product[] }>
      ]);
      return { orders: ordersJson.orders, settings: settingsJson.settings, tableGroups: groupsJson.groups, products: productsJson.products };
    }
  });
  const orders = snapshotQuery.data?.orders ?? [];
  const settings = snapshotQuery.data?.settings ?? { total_tables: adminRestaurant.tables.length };
  const tableGroups = snapshotQuery.data?.tableGroups ?? [];
  const products = snapshotQuery.data?.products ?? [];
  const loading = snapshotQuery.isPending;
  const refetchSnapshot = snapshotQuery.refetch;
  const setSnapshot = (updater: (current: AdminSnapshot) => AdminSnapshot) => {
    queryClient.setQueryData<AdminSnapshot>(snapshotKey, (current) => updater(current ?? { orders: [], settings, tableGroups: [], products: [] }));
  };
  const revalidateSnapshot = () => {
    void queryClient.invalidateQueries({ queryKey: snapshotKey, refetchType: "none" });
  };
  const setOrders = (updater: React.SetStateAction<Order[]>) => {
    setSnapshot((current) => ({ ...current, orders: typeof updater === "function" ? (updater as (value: Order[]) => Order[])(current.orders) : updater }));
  };
  const setSettings = (value: { total_tables: number }) => setSnapshot((current) => ({ ...current, settings: value }));
  const setTableGroups = (value: React.SetStateAction<TableGroup[]>) => setSnapshot((current) => ({ ...current, tableGroups: typeof value === "function" ? (value as (current: TableGroup[]) => TableGroup[])(current.tableGroups) : value }));
  const setProducts = (value: React.SetStateAction<Product[]>) => setSnapshot((current) => ({ ...current, products: typeof value === "function" ? (value as (current: Product[]) => Product[])(current.products) : value }));
  const canEditStock = role === "admin" || role === "mutfak" || role === "garson" || role === "kasiyer";
  const [selectedTable, setSelectedTable] = useState<string | null>(null);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [mergeMode, setMergeMode] = useState(false);
  const [mergeTables, setMergeTables] = useState<string[]>([]);
  const [serviceTarget, setServiceTarget] = useState<ServiceTarget | null>(null);
  const [paymentRequest, setPaymentRequest] = useState<PaymentRequest | null>(null);
  const [moveRequest, setMoveRequest] = useState<{ from: string; to: string } | null>(null);
  const [deletedOrderToast, setDeletedOrderToast] = useState<DeletedOrderToast | null>(null);
  const [loadingActions, setLoadingActions] = useState<Record<string, boolean>>({});
  const orderMutationVersions = useRef(new Map<string, number>());
  const groupMutationVersions = useRef(new Map<string, number>());
  const itemMutationVersions = useRef(new Map<string, number>());
  const serviceMutationVersions = useRef(new Map<string, number>());
  const serviceOptimisticOrderIds = useRef(new Map<string, string>());
  const pendingOptimisticItemMutations = useRef(new Map<string, Array<{ productId: string; action: string; flag?: ItemFlag | null }>>());
  const backgroundRefreshBlockedUntil = useRef(0);

  const setActionLoading = (key: string, isLoading: boolean) => {
    if (isLoading) backgroundRefreshBlockedUntil.current = Date.now() + 30000;
    setLoadingActions((prev) => ({ ...prev, [key]: isLoading }));
  };

  const blockBackgroundRefresh = () => {
    backgroundRefreshBlockedUntil.current = Date.now() + 30000;
  };

  const load = useCallback(async () => {
    await refetchSnapshot();
  }, [refetchSnapshot]);

  useEffect(() => {
    const source = new EventSource(adminApi("/api/orders/events"));
    source.addEventListener("orders", (event) => {
      if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        new Notification("Yeni sipariş", { body: "Sipariş panelini kontrol edin.", icon: adminRestaurant.logo });
      }
      if (Date.now() < backgroundRefreshBlockedUntil.current) return;
      try {
        const incoming = JSON.parse((event as MessageEvent<string>).data) as { order?: Order };
        if (!incoming.order) return revalidateSnapshot();
        const order = station
          ? {
            ...incoming.order,
            items: incoming.order.items.filter((item) => item.station === station),
            pending_additional_items: incoming.order.pending_additional_items?.filter((item) => item.station === station) ?? null
          }
          : incoming.order;
        const hasVisibleItems = order.items.length > 0 || Boolean(order.pending_additional_items?.length);
        const active = ["new", "approved", "ready", "served", "paid"].includes(order.status);
        setOrders((current) => {
          const withoutIncoming = current.filter((row) => row.id !== order.id);
          return active && (!station || hasVisibleItems) ? [order, ...withoutIncoming] : withoutIncoming;
        });
      } catch {
        revalidateSnapshot();
      }
    });
    source.addEventListener("settings", () => revalidateSnapshot());
    source.addEventListener("table_groups", () => revalidateSnapshot());
    source.addEventListener("availability", () => revalidateSnapshot());
    source.addEventListener("stock", () => void queryClient.refetchQueries({ queryKey: ["stock-items", restaurantSlug] }));
    const interval = window.setInterval(() => {
      if (Date.now() >= backgroundRefreshBlockedUntil.current) void refetchSnapshot();
    }, 20000);
    return () => {
      source.close();
      window.clearInterval(interval);
    };
  }, [restaurantSlug, refetchSnapshot]);

  useEffect(() => {
    const allowed = new Set(["orders", "kitchen", "adisyon", "expenses", "stock", "settings", "logs"]);
    const applyHash = () => {
      const value = window.location.hash.slice(1);
      if (allowed.has(value)) setTab(value as typeof tab);
      hashReady.current = true;
    };
    applyHash();
    window.addEventListener("hashchange", applyHash);
    return () => window.removeEventListener("hashchange", applyHash);
  }, []);

  useEffect(() => {
    if (hashReady.current && window.location.hash !== `#${tab}`) {
      window.history.replaceState(null, "", `#${tab}`);
    }
  }, [tab]);

  useEffect(() => {
    if (!deletedOrderToast) return;
    const timeout = window.setTimeout(() => setDeletedOrderToast(null), 8000);
    return () => window.clearTimeout(timeout);
  }, [deletedOrderToast]);

  const tables = Array.from({ length: settings.total_tables }, (_, index) => String(index + 1));
  const groupedViews = useMemo<GroupedOrderView[]>(() => {
    return tableGroups
      .map((group) => {
        const memberOrders = group.member_tables.flatMap((table) => orders.filter((order) => order.table_no === table));
        if (!memberOrders.length) return null;
        const items = memberOrders.flatMap((order) => order.items.map((item) => ({ ...item, id: `${order.id}:${item.id}` })));
        const pending = memberOrders.flatMap((order) => (order.pending_additional_items ?? []).map((item) => ({ ...item, id: `${order.id}:${item.id}` })));
        const payments = memberOrders.flatMap((order) => order.payments);
        const primaryOrders = memberOrders.filter((order) => order.order_type !== "additional");
        const baseOrders = primaryOrders.length ? primaryOrders : memberOrders;
        const baseOrder = [...baseOrders].sort((left, right) => right.created_at.localeCompare(left.created_at))[0];
        const statuses = new Set(baseOrders.map((order) => order.status));
        const status: OrderStatus = statuses.has("new") ? "new" : statuses.has("approved") ? "approved" : statuses.has("ready") ? "ready" : statuses.has("served") ? "served" : statuses.has("paid") ? "paid" : baseOrder.status;
        return {
          group,
          memberOrderIds: memberOrders.map((order) => order.id),
          order: {
            ...baseOrder,
            order_type: "primary",
            parent_order_id: null,
            id: `group:${group.id}`,
            table_no: group.member_tables.join(" + "),
            items,
            pending_additional_items: pending.length ? pending : null,
            payments,
            total: memberOrders.reduce((sum, order) => sum + Number(order.total), 0),
            status,
            has_new_additional: memberOrders.some((order) => order.order_type === "additional" && ["new", "approved"].includes(order.status)),
            additional_order_ids: memberOrders.filter((order) => order.order_type === "additional").map((order) => order.id),
            created_at: memberOrders.reduce((min, order) => (order.created_at < min ? order.created_at : min), memberOrders[0].created_at),
            updated_at: memberOrders.reduce((max, order) => (order.updated_at > max ? order.updated_at : max), memberOrders[0].updated_at)
          }
        } as GroupedOrderView;
      })
      .filter((view): view is GroupedOrderView => Boolean(view));
  }, [orders, tableGroups]);

  const activeByTable = useMemo(() => {
    const groupedTables = new Set(groupedViews.flatMap((view) => view.group.member_tables));
    const map = new Map<string, Order | GroupedOrderView>();
    for (const groupView of groupedViews) {
      for (const table of groupView.group.member_tables) map.set(table, groupView);
    }

    // Group all non-table-group orders by table_no
    const ordersByTable = new Map<string, Order[]>();
    for (const order of orders) {
      if (groupedTables.has(order.table_no)) continue;
      const existing = ordersByTable.get(order.table_no) ?? [];
      existing.push(order);
      ordersByTable.set(order.table_no, existing);
    }

    // Merge multiple orders for the same table into one combined order
    for (const [table, tableOrders] of ordersByTable) {
      if (tableOrders.length === 1) {
        const only = tableOrders[0];
        map.set(table, only.order_type === "additional" ? { ...only, has_new_additional: ["new", "approved"].includes(only.status), additional_order_ids: [only.id] } : only);
      } else {
        // Merge all items from all orders into the newest order's shell
        const allItems = tableOrders.flatMap((o) => o.items.map((item) => ({ ...item, id: `${o.id}:${item.id}` })));
        const allPending = tableOrders.flatMap((o) => (o.pending_additional_items ?? []).map((item) => ({ ...item, id: `${o.id}:${item.id}` })));
        const allPayments = tableOrders.flatMap((o) => o.payments);
        const totalAmount = tableOrders.reduce((sum, o) => sum + Number(o.total), 0);
        const primaryOrders = tableOrders.filter((order) => order.order_type !== "additional");
        const baseOrders = primaryOrders.length ? primaryOrders : tableOrders;
        const baseNewest = [...baseOrders].sort((left, right) => right.created_at.localeCompare(left.created_at))[0];
        const statuses = new Set(baseOrders.map((o) => o.status));
        const mergedStatus: OrderStatus = statuses.has("new") ? "new" : statuses.has("approved") ? "approved" : statuses.has("ready") ? "ready" : statuses.has("served") ? "served" : statuses.has("paid") ? "paid" : baseNewest.status;
        const merged: Order = {
          ...baseNewest,
          order_type: "primary",
          parent_order_id: null,
          items: allItems,
          pending_additional_items: allPending.length ? allPending : null,
          payments: allPayments,
          total: totalAmount,
          status: mergedStatus,
          has_new_additional: tableOrders.some((order) => order.order_type === "additional" && ["new", "approved"].includes(order.status)),
          additional_order_ids: tableOrders.filter((order) => order.order_type === "additional").map((order) => order.id)
        };
        map.set(table, merged);
      }
    }

    return map;
  }, [groupedViews, orders]);

  const visibleTables = useMemo(() => {
    const normalized = tableFilter.trim().toLocaleLowerCase("tr-TR");
    const filtered = tables.filter((table) => !normalized || table.toLocaleLowerCase("tr-TR").includes(normalized));
    const newTimes = (table: string) => orders.filter((order) => order.table_no === table && order.status === "new").map((order) => new Date(order.created_at).getTime());
    return [...filtered].sort((left, right) => {
      if (orderSort === "table") return Number(left) - Number(right);
      const leftTimes = newTimes(left);
      const rightTimes = newTimes(right);
      const leftTime = leftTimes.length ? (orderSort === "last-new" ? Math.max(...leftTimes) : Math.min(...leftTimes)) : (orderSort === "last-new" ? -Infinity : Infinity);
      const rightTime = rightTimes.length ? (orderSort === "last-new" ? Math.max(...rightTimes) : Math.min(...rightTimes)) : (orderSort === "last-new" ? -Infinity : Infinity);
      if (leftTime !== rightTime) return orderSort === "last-new" ? rightTime - leftTime : leftTime - rightTime;
      return Number(left) - Number(right);
    });
  }, [tables, orders, orderSort, tableFilter]);

  const selectedOrder = (() => {
    if (!selectedTable) return null;
    const row = activeByTable.get(selectedTable);
    if (!row) return null;
    if ("group" in row) return null; // handled by selectedGroup
    return row as Order;
  })();
  const selectedGroup = groupedViews.find((view) => view.group.id === selectedGroupId) ?? null;

  const updateOrder = async (id: string, body: unknown) => {
    if (id.startsWith("optimistic:")) {
      return;
    }
    blockBackgroundRefresh();
    const mutationVersion = (orderMutationVersions.current.get(id) ?? 0) + 1;
    orderMutationVersions.current.set(id, mutationVersion);
    const previousOrder = orders.find((order) => order.id === id);
    if (body && typeof body === "object" && "status" in body) {
      const status = (body as { status?: OrderStatus }).status;
      if (status) {
        setOrders((current) => current.map((order) => {
          if (order.id !== id) return order;
          const pending = status === "approved" ? order.pending_additional_items ?? [] : [];
          const items = pending.length ? applyClientPendingItems(order.items, pending) : order.items;
          const hasPositiveChange = pending.some((item) => item.qty > 0);
          const preserveReadyState = (order.status === "ready" || order.status === "served") && !hasPositiveChange;
          return {
            ...order,
            status: pending.length ? (items.length ? (preserveReadyState ? order.status : status) : "cancelled") : status,
            items,
            total: pending.length ? clientOrderTotal(items) : order.total,
            pending_additional_items: pending.length ? null : order.pending_additional_items,
            pending_previous_status: pending.length ? null : order.pending_previous_status,
            updated_at: new Date().toISOString()
          };
        }));
      }
    }
    try {
      const response = await fetch(adminApi(`/api/orders/${id}`), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
      const payload = (await response.json().catch(() => ({}))) as { order?: Order; error?: string };
      if (!response.ok || !payload.order) throw new Error(payload.error ?? "İşlem başarısız.");
      if (orderMutationVersions.current.get(id) === mutationVersion) {
        revalidateSnapshot();
      }
    } catch (error) {
      if (orderMutationVersions.current.get(id) === mutationVersion) {
        if (previousOrder) setOrders((current) => current.map((order) => order.id === id ? previousOrder : order));
        toast.error(error instanceof Error ? error.message : "İşlem başarısız.");
      }
    }
  };

  const updateOrderNote = async (id: string, note: string) => {
    blockBackgroundRefresh();
    const previousOrder = orders.find((order) => order.id === id);
    const normalizedNote = note.trim();
    setOrders((current) => current.map((order) => order.id === id ? { ...order, note: normalizedNote || undefined, updated_at: new Date().toISOString() } : order));
    try {
      const response = await fetch(adminApi(`/api/orders/${id}`), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: normalizedNote || null })
      });
      const payload = (await response.json().catch(() => ({}))) as { order?: Order; error?: string };
      if (!response.ok || !payload.order) throw new Error(payload.error ?? "Sipariş notu kaydedilemedi.");
      revalidateSnapshot();
      return true;
    } catch (error) {
      if (previousOrder) setOrders((current) => current.map((order) => order.id === id ? previousOrder : order));
      toast.error(error instanceof Error ? error.message : "Sipariş notu kaydedilemedi.");
      return false;
    }
  };

  const cancelPending = async (id: string) => {
    blockBackgroundRefresh();
    const previousOrder = orders.find((order) => order.id === id);
    if (!previousOrder?.pending_additional_items?.length) return;
    setOrders((current) => current.map((order) => order.id === id ? {
      ...order,
      status: order.pending_previous_status ?? order.status,
      pending_additional_items: null,
      pending_previous_status: null,
      updated_at: new Date().toISOString()
    } : order));
    try {
      const response = await fetch(adminApi(`/api/orders/${id}`), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cancelPending: true })
      });
      const payload = (await response.json().catch(() => ({}))) as { order?: Order; error?: string };
      if (!response.ok || !payload.order) throw new Error(payload.error ?? "Ek sipariş iptal edilemedi.");
      revalidateSnapshot();
    } catch (error) {
      setOrders((current) => current.map((order) => order.id === id ? previousOrder : order));
      toast.error(error instanceof Error ? error.message : "Ek sipariş iptal edilemedi.");
    }
  };

  const mutateItem = async (passedOrderId: string, passedItemId: string, action: string, flag?: ItemFlag | null) => {
    let orderId = passedOrderId;
    let itemId = passedItemId;
    if (!passedOrderId.startsWith("optimistic:") && passedItemId.includes(":") && !passedItemId.includes(":optimistic:")) {
      const colonIndex = passedItemId.indexOf(":");
      orderId = passedItemId.substring(0, colonIndex);
      itemId = passedItemId.substring(colonIndex + 1);
    }
    if (orderId.startsWith("optimistic:")) {
      const target = orders.find((order) => order.id === orderId);
      const targetItem = target?.items.find((item) => item.id === itemId);
      if (!target || !targetItem) return;
      const queued = pendingOptimisticItemMutations.current.get(orderId) ?? [];
      queued.push({ productId: targetItem.productId, action, flag });
      pendingOptimisticItemMutations.current.set(orderId, queued);
      setOrders((current) => current.map((order) => {
        if (order.id !== orderId) return order;
        const nextItems = order.items.map((item) => ({ ...item }));
        const index = nextItems.findIndex((item) => item.id === itemId || sameClientOrderItem(item, targetItem));
        if (index < 0) return order;
        if (action === "inc") nextItems[index].qty += 1;
        if (action === "dec") {
          if (nextItems[index].qty > 1) nextItems[index].qty -= 1;
          else nextItems.splice(index, 1);
        }
        if (action === "delete") nextItems.splice(index, 1);
        if (action === "flag") nextItems[index].flag = flag ?? undefined;
        return { ...order, items: nextItems, total: clientOrderTotal(nextItems), status: nextItems.length ? order.status : "cancelled", updated_at: new Date().toISOString() };
      }));
      return;
    }
    blockBackgroundRefresh();
    const mutationKey = `${orderId}:${itemId}`;
    const mutationVersion = (itemMutationVersions.current.get(mutationKey) ?? 0) + 1;
    itemMutationVersions.current.set(mutationKey, mutationVersion);
    const target = orders.find((order) => order.id === orderId);
    const targetItem = target?.items.find((item) => item.id === itemId);
    if (!target || !targetItem) {
      return;
    }
    const isConfirmed = confirmedOrderStatuses.includes(target.status);
    const delta = action === "inc" ? 1 : action === "dec" ? -1 : action === "delete" ? -targetItem.qty : 0;
    const optimisticAdditionalId = isConfirmed && action !== "flag" ? `optimistic:additional-change:${orderId}:${Date.now()}` : null;
    setOrders((current) => current.map((order) => {
      if (order.id !== orderId) return order;
      if (isConfirmed && action !== "flag") {
        return order;
      }
      const nextItems = order.items.map((item) => ({ ...item }));
      const itemIndex = nextItems.findIndex((item) => item.id === itemId);
      if (itemIndex < 0) return order;
      if (action === "inc") nextItems[itemIndex].qty += 1;
      if (action === "dec") {
        if (nextItems[itemIndex].qty > 1) nextItems[itemIndex].qty -= 1;
        else nextItems.splice(itemIndex, 1);
      }
      if (action === "delete") nextItems.splice(itemIndex, 1);
      if (action === "flag") nextItems[itemIndex].flag = flag ?? undefined;
      return {
        ...order,
        items: nextItems,
        total: clientOrderTotal(nextItems),
        status: nextItems.length ? order.status : "cancelled",
        updated_at: new Date().toISOString()
      };
    }));
    if (optimisticAdditionalId) {
      setOrders((current) => [{
        id: optimisticAdditionalId,
        table_no: target.table_no,
        order_type: "additional",
        parent_order_id: orderId,
        items: [{ ...targetItem, id: `${targetItem.id}:optimistic`, qty: delta }],
        pending_additional_items: null,
        status: "new",
        total: Number((targetItem.price * delta).toFixed(2)),
        payments: [],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      }, ...current]);
    }
    try {
      const response = await fetch(adminApi(`/api/orders/${orderId}/items`), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId, action, flag })
      });
      const data = (await response.json().catch(() => ({}))) as { order?: Order; error?: string };
      if (!response.ok || !data.order) throw new Error(data.error ?? "İşlem başarısız.");
      if (optimisticAdditionalId && data.order.order_type === "additional") {
        setOrders((current) => [data.order!, ...current.filter((order) => order.id !== optimisticAdditionalId && order.id !== data.order!.id)]);
      }
      if (itemMutationVersions.current.get(mutationKey) === mutationVersion) revalidateSnapshot();
    } catch (error) {
      if (itemMutationVersions.current.get(mutationKey) === mutationVersion) {
        if (optimisticAdditionalId) {
          setOrders((current) => current.filter((order) => order.id !== optimisticAdditionalId));
          toast.error(error instanceof Error ? error.message : "İşlem başarısız.");
          return;
        }
        setOrders((current) => current.map((order) => {
          if (order.id !== orderId) return order;
          if (isConfirmed && action !== "flag") {
            const pending = mergeClientPendingItems(order.pending_additional_items ?? [], [{ ...targetItem, qty: -delta }]);
            const restoredStatus = delta > 0 && (target.status === "ready" || target.status === "served") ? target.status : order.status;
            return { ...order, status: restoredStatus, pending_additional_items: pending.length ? pending : null, pending_previous_status: pending.length ? order.pending_previous_status : null };
          }
          const nextItems = order.items.map((item) => ({ ...item }));
          const currentIndex = nextItems.findIndex((item) => item.id === itemId);
          if (action === "inc" && currentIndex >= 0) {
            if (nextItems[currentIndex].qty > 1) nextItems[currentIndex].qty -= 1;
            else nextItems.splice(currentIndex, 1);
          } else if (action === "dec") {
            if (currentIndex >= 0) nextItems[currentIndex].qty += 1;
            else nextItems.push({ ...targetItem, qty: 1 });
          } else if (action === "delete") {
            const same = nextItems.find((item) => sameClientOrderItem(item, targetItem));
            if (same) same.qty += targetItem.qty;
            else nextItems.push({ ...targetItem });
          } else if (action === "flag" && currentIndex >= 0) {
            nextItems[currentIndex].flag = targetItem.flag ?? undefined;
          }
          return { ...order, items: nextItems, total: clientOrderTotal(nextItems), status: nextItems.length ? order.status : "cancelled" };
        }));
        toast.error(error instanceof Error ? error.message : "İşlem başarısız.");
      }
    }
  };

  const payment = async (order: Order, type: PaymentType, amount?: number) => {
    const tableOrders = orders.filter((o) => o.table_no === order.table_no);
    const paid = tableOrders.reduce((sum, o) => sum + o.payments.reduce((s, row) => s + Number(row.amount), 0), 0);
    const total = tableOrders.reduce((sum, o) => sum + Number(o.total), 0);
    const remaining = Math.max(0, Number((total - paid).toFixed(2)));
    setPaymentRequest({
      mode: "group",
      type,
      title: `Masa ${order.table_no}`,
      max: remaining,
      amount: String(amount ?? remaining),
      splitAmounts: [],
      memberOrderIds: tableOrders.map((o) => o.id)
    });
  };

  const groupStatus = async (view: GroupedOrderView, status: OrderStatus) => {
    blockBackgroundRefresh();
    const mutationVersion = (groupMutationVersions.current.get(view.group.id) ?? 0) + 1;
    groupMutationVersions.current.set(view.group.id, mutationVersion);
    const previous = orders;
    setOrders((current) => current.map((order) => {
      if (!view.memberOrderIds.includes(order.id)) return order;
      const pending = status === "approved" ? order.pending_additional_items ?? [] : [];
      const items = pending.length ? applyClientPendingItems(order.items, pending) : order.items;
      const hasPositiveChange = pending.some((item) => item.qty > 0);
      const preserveReadyState = (order.status === "ready" || order.status === "served") && !hasPositiveChange;
      return {
        ...order,
        status: pending.length ? (items.length ? (preserveReadyState ? order.status : status) : "cancelled") : status,
        items,
        total: pending.length ? clientOrderTotal(items) : order.total,
        pending_additional_items: pending.length ? null : order.pending_additional_items,
        pending_previous_status: pending.length ? null : order.pending_previous_status,
        updated_at: new Date().toISOString()
      };
    }));
    try {
      const responses = await Promise.all(view.memberOrderIds.map((id) =>
        fetch(adminApi(`/api/orders/${id}`), {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status })
        })
      ));
      const payloads = await Promise.all(responses.map((response) => response.json().catch(() => ({})) as Promise<{ order?: Order; error?: string }>));
      const failed = payloads.find((payload, index) => !responses[index].ok || !payload.order);
      if (failed) throw new Error(failed.error ?? "İşlem başarısız.");
      if (groupMutationVersions.current.get(view.group.id) === mutationVersion) {
        revalidateSnapshot();
        if (status === "completed") {
          void fetch(adminApi(`/api/table-groups?id=${encodeURIComponent(view.group.id)}`), { method: "DELETE" });
        } else if (status === "cancelled") {
          setSelectedGroupId(null);
        }
      }
    } catch (error) {
      if (groupMutationVersions.current.get(view.group.id) === mutationVersion) {
        setOrders(previous);
        toast.error(error instanceof Error ? error.message : "İşlem başarısız.");
      }
    }
  };

  const groupPayment = async (view: GroupedOrderView, type: PaymentType) => {
    const paid = view.order.payments.reduce((sum, row) => sum + Number(row.amount), 0);
    const remaining = Math.max(0, Number((view.order.total - paid).toFixed(2)));
    setPaymentRequest({
      mode: "group",
      type,
      title: `Masa ${view.group.member_tables.join(" + ")}`,
      max: remaining,
      amount: String(remaining),
      splitAmounts: [],
      memberOrderIds: view.memberOrderIds
    });
  };

  const submitPayment = async () => {
    if (!paymentRequest) return;
    const amounts = (paymentRequest.splitAmounts.length ? paymentRequest.splitAmounts : [paymentRequest.amount])
      .map((amount) => Number(amount))
      .filter((amount) => Number.isFinite(amount) && amount > 0)
      .map((amount) => Number(amount.toFixed(2)));
    const paymentTotal = Number(amounts.reduce((sum, amount) => sum + amount, 0).toFixed(2));
    if (!amounts.length || paymentTotal <= 0 || paymentTotal > paymentRequest.max + 0.001) return;
    blockBackgroundRefresh();

    const previous = orders;
    const allocations: Array<{ orderId: string; amount: number }> = [];
    if (paymentRequest.mode === "order" && paymentRequest.orderId) {
      allocations.push(...amounts.map((amount) => ({ orderId: paymentRequest.orderId!, amount })));
    } else {
      const orderRemaining = new Map<string, number>();
      for (const orderId of paymentRequest.memberOrderIds ?? []) {
        const order = orders.find((row) => row.id === orderId);
        if (!order) continue;
        const paid = order.payments.reduce((sum, row) => sum + Number(row.amount), 0);
        orderRemaining.set(orderId, Math.max(0, Number((order.total - paid).toFixed(2))));
      }
      for (const requestedAmount of amounts) {
        let remainingPayment = requestedAmount;
        for (const orderId of paymentRequest.memberOrderIds ?? []) {
          if (remainingPayment <= 0) break;
          const remaining = orderRemaining.get(orderId) ?? 0;
          const amount = Math.min(remaining, remainingPayment);
          if (amount > 0) {
            allocations.push({ orderId, amount });
            orderRemaining.set(orderId, Number((remaining - amount).toFixed(2)));
            remainingPayment = Number((remainingPayment - amount).toFixed(2));
          }
        }
      }
    }
    const paymentAt = new Date().toISOString();
    setOrders((current) => current.map((order) => {
      const orderPayments = allocations.filter((allocation) => allocation.orderId === order.id);
      if (!orderPayments.length) return order;
      const payments = [...order.payments, ...orderPayments.map((payment) => ({ type: paymentRequest.type, amount: payment.amount, at: paymentAt }))];
      const paidTotal = payments.reduce((sum, payment) => sum + Number(payment.amount), 0);
      return { ...order, payments, payment_type: payments.length === 1 ? paymentRequest.type : "mixed", status: paidTotal >= order.total ? "paid" : order.status, updated_at: paymentAt };
    }));
    setPaymentRequest(null);
    setActionLoading("submit-payment", true);
    try {
      for (const allocation of allocations) {
        const response = await fetch(adminApi(`/api/orders/${allocation.orderId}`), {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ payment: { type: paymentRequest.type, amount: allocation.amount } })
        });
        const payload = (await response.json().catch(() => ({}))) as { order?: Order; error?: string };
        if (!response.ok || !payload.order) throw new Error(payload.error ?? "Ödeme alınamadı.");
        revalidateSnapshot();
      }
      revalidateSnapshot();
    } catch (error) {
      setOrders(previous);
      toast.error(error instanceof Error ? error.message : "Ödeme alınamadı.");
    } finally {
      setActionLoading("submit-payment", false);
    }
  };

  const undoPayment = async (orderId: string) => {
    blockBackgroundRefresh();
    const previous = orders;
    const target = orders.find((order) => order.id === orderId);
    if (!target?.payments.length) {
      return;
    }
    setOrders((current) => current.map((order) => order.id === orderId ? {
      ...order,
      payments: order.payments.slice(0, -1),
      payment_type: order.payments.length > 2 ? "mixed" : order.payments.length === 2 ? order.payments[0].type : undefined,
      status: order.status === "paid" ? "served" : order.status,
      updated_at: new Date().toISOString()
    } : order));
    try {
      const response = await fetch(adminApi(`/api/orders/${orderId}`), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ undoPayment: true })
      });
      const payload = (await response.json().catch(() => ({}))) as { order?: Order; error?: string };
      if (!response.ok || !payload.order) throw new Error(payload.error ?? "Ödeme geri alınamadı.");
      revalidateSnapshot();
    } catch (error) {
      setOrders(previous);
      toast.error(error instanceof Error ? error.message : "Ödeme geri alınamadı.");
    }
  };

  const undoGroupPayment = async (view: GroupedOrderView) => {
    blockBackgroundRefresh();
    const previous = orders;
    try {
      const target = [...view.memberOrderIds].reverse().map((id) => orders.find((order) => order.id === id)).find((order) => (order?.payments.length ?? 0) > 0);
      if (!target) return;
      const response = await fetch(adminApi(`/api/orders/${target.id}`), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ undoPayment: true })
      });
      const payload = (await response.json().catch(() => ({}))) as { order?: Order; error?: string };
      if (!response.ok || !payload.order) throw new Error(payload.error ?? "Ödeme geri alınamadı.");
      revalidateSnapshot();
    } catch (error) {
      setOrders(previous);
      toast.error(error instanceof Error ? error.message : "Ödeme geri alınamadı.");
    }
  };

  const groupItem = async (_groupOrderId: string, encodedItemId: string, action: string, flag?: ItemFlag | null) => {
    const colonIdx = encodedItemId.indexOf(":");
    if (colonIdx === -1) return;
    const orderId = encodedItemId.substring(0, colonIdx);
    const itemId = encodedItemId.substring(colonIdx + 1);
    await mutateItem(orderId, itemId, action, flag);
  };

  const toggleMergeTable = (table: string) => {
    setMergeTables((current) => (current.includes(table) ? current.filter((row) => row !== table) : [...current, table]));
  };

  const saveMerge = async () => {
    if (mergeTables.length < 2) return;
    blockBackgroundRefresh();
    const previousGroups = tableGroups;
    const optimisticGroup: TableGroup = {
      id: `optimistic:${Date.now()}`,
      master_table_no: mergeTables[0],
      member_tables: [...mergeTables],
      created_at: new Date().toISOString()
    };
    setTableGroups([...tableGroups, optimisticGroup]);
    setMergeMode(false);
    setMergeTables([]);
    try {
      const response = await fetch(adminApi("/api/table-groups"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ member_tables: mergeTables, restaurantSlug })
      });
      const payload = (await response.json().catch(() => ({}))) as { group?: TableGroup; error?: string };
      if (!response.ok || !payload.group) throw new Error(payload.error ?? "Masalar birleştirilemedi.");
      setTableGroups((tableGroupsNow) => tableGroupsNow.map((group) => group.id === optimisticGroup.id ? payload.group! : group));
      revalidateSnapshot();
    } catch (error) {
      setTableGroups(previousGroups);
      toast.error(error instanceof Error ? error.message : "Masalar birleştirilemedi.");
    }
  };

  const splitGroup = async (groupId: string) => {
    blockBackgroundRefresh();
    const previousGroups = tableGroups;
    setTableGroups(tableGroups.filter((group) => group.id !== groupId));
    setSelectedGroupId(null);
    try {
      const response = await fetch(adminApi(`/api/table-groups?id=${encodeURIComponent(groupId)}`), { method: "DELETE" });
      if (!response.ok) throw new Error("Masa grubu ayrılamadı.");
      revalidateSnapshot();
    } catch (error) {
      setTableGroups(previousGroups);
      toast.error(error instanceof Error ? error.message : "Masa grubu ayrılamadı.");
    }
  };

  const openServiceForTable = (table: string, title = `Masa ${table}`) => {
    setSelectedTable(table);
    setServiceTarget({ table_no: table, title });
  };

  const openServiceForGroup = (view: GroupedOrderView) => {
    const table = view.group.member_tables.at(-1) ?? view.group.master_table_no;
    setServiceTarget({ table_no: table, title: `Masa ${view.group.member_tables.join(" + ")}` });
  };

  const addServiceProduct = async (product: Product) => {
    if (!serviceTarget) return;
    blockBackgroundRefresh();
    const target = serviceTarget;
    const serviceKey = `${target.table_no}:${product.id}`;
    const mutationVersion = (serviceMutationVersions.current.get(serviceKey) ?? 0) + 1;
    serviceMutationVersions.current.set(serviceKey, mutationVersion);
    const item: OrderItem = {
      id: product.id,
      productId: product.id,
      name: product.name,
      price: product.price,
      qty: 1,
      category: product.category,
      station: product.station
    };
    const existingAtStart = [...orders]
      .filter((order) => order.table_no === target.table_no && ["new", "approved", "ready", "served"].includes(order.status))
      .sort((left, right) => right.updated_at.localeCompare(left.updated_at))[0];
    const confirmedExisting = Boolean(existingAtStart && confirmedOrderStatuses.includes(existingAtStart.status));
    const optimisticId = confirmedExisting ? `optimistic:additional:${target.table_no}:${Date.now()}` : existingAtStart?.id ?? serviceOptimisticOrderIds.current.get(target.table_no) ?? `optimistic:${target.table_no}:${Date.now()}`;
    if (!existingAtStart && !confirmedExisting) serviceOptimisticOrderIds.current.set(target.table_no, optimisticId);
    const optimisticItemId = `${item.id}:optimistic:${Date.now()}`;
    setOrders((current) => {
      if (confirmedExisting) {
        return [{
          id: optimisticId,
          table_no: target.table_no,
          order_type: "additional",
          parent_order_id: existingAtStart?.id ?? null,
          items: [{ ...item, id: optimisticItemId }],
          pending_additional_items: null,
          status: "new",
          total: item.price,
          payments: [],
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        }, ...current];
      }
      const existing = current.find((order) => order.id === optimisticId) ?? current.find((order) => order.table_no === target.table_no && ["new", "approved", "ready", "served"].includes(order.status));
      const optimisticItem = { ...item, id: optimisticItemId };
      if (!existing) {
        return [{
          id: optimisticId,
          table_no: target.table_no,
          order_type: "primary",
          parent_order_id: null,
          items: [optimisticItem],
          pending_additional_items: null,
          status: "new",
          total: item.price,
          payments: [],
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        }, ...current];
      }
      return current.map((order) => {
        if (order.id !== existing.id) return order;
        return {
          ...order,
          items: order.items.some((row) => row.productId === optimisticItem.productId && row.name === optimisticItem.name && row.price === optimisticItem.price && !row.flag)
            ? order.items.map((row) => row.productId === optimisticItem.productId && row.name === optimisticItem.name && row.price === optimisticItem.price && !row.flag ? { ...row, qty: row.qty + 1 } : row)
            : [...order.items, optimisticItem],
          total: Number((order.total + item.price).toFixed(2)),
          updated_at: new Date().toISOString()
        };
      });
    });
    try {
      const response = await fetch(adminApi("/api/table-items"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ table_no: target.table_no, items: [item], restaurantSlug })
      });
      const payload = (await response.json().catch(() => ({}))) as { order?: Order; error?: string };
      if (!response.ok || !payload.order) throw new Error(payload.error ?? "Servis eklenemedi.");
      if (optimisticId.startsWith("optimistic:")) {
        serviceOptimisticOrderIds.current.set(target.table_no, payload.order.id);
        setOrders((current) => current.map((order) => order.id === optimisticId ? {
          ...payload.order!,
          items: order.items.map((localItem) => {
            if (!localItem.id.includes(":optimistic:")) return localItem;
            const serverItem = payload.order!.items.find((row) => sameClientOrderItem(row, localItem));
            return serverItem ? { ...localItem, id: serverItem.id } : localItem;
          }),
          total: order.total,
          status: order.status,
          updated_at: order.updated_at
        } : order));
        try {
          const queued = pendingOptimisticItemMutations.current.get(optimisticId) ?? [];
          const remaining: Array<{ productId: string; action: string; flag?: ItemFlag | null }> = [];
          for (const mutation of queued) {
            const serverItem = payload.order.items.find((row) => row.productId === mutation.productId);
            if (!serverItem) {
              remaining.push(mutation);
              continue;
            }
            const response = await fetch(adminApi(`/api/orders/${payload.order.id}/items`), {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ itemId: serverItem.id, action: mutation.action, flag: mutation.flag })
            });
            if (!response.ok) throw new Error("İlk servis değişikliği kaydedilemedi.");
          }
          if (remaining.length) pendingOptimisticItemMutations.current.set(optimisticId, remaining);
          else pendingOptimisticItemMutations.current.delete(optimisticId);
        } catch (error) {
          toast.error(error instanceof Error ? error.message : "İlk servis değişikliği kaydedilemedi.");
        }
      }
      if (serviceMutationVersions.current.get(serviceKey) === mutationVersion) revalidateSnapshot();
    } catch (error) {
      if (serviceMutationVersions.current.get(serviceKey) === mutationVersion) {
        setOrders((current) => current.flatMap((order) => {
          if (order.id === optimisticId && optimisticId.startsWith("optimistic:")) return [];
          if (order.table_no !== target.table_no) return [order];
          const row = order.items.find((entry) => entry.productId === item.productId && entry.name === item.name && entry.price === item.price && !entry.flag);
          if (!row) return [order];
          const nextItems = row.qty > 1
            ? order.items.map((entry) => entry.id === row.id ? { ...entry, qty: entry.qty - 1 } : entry)
            : order.items.filter((entry) => entry.id !== row.id);
          return [{ ...order, items: nextItems, total: clientOrderTotal(nextItems) }];
        }));
        toast.error(error instanceof Error ? error.message : "Servis eklenemedi.");
      }
    }
  };

  const deleteOrders = async (targetOrders: Order[]) => {
    if (!targetOrders.length) return;
    blockBackgroundRefresh();
    const previous = orders;
    const ids = new Set(targetOrders.map((order) => order.id));
    setOrders((current) => current.filter((order) => !ids.has(order.id)));
    setSelectedTable(null);
    setSelectedGroupId(null);
    setDeletedOrderToast({ orders: targetOrders });
    try {
      const responses = await Promise.all(targetOrders.map((order) => fetch(adminApi(`/api/orders/${order.id}`), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "cancelled" })
      })));
      if (responses.some((response) => !response.ok)) throw new Error("Sipariş silinemedi.");
      revalidateSnapshot();
    } catch (error) {
      setOrders(previous);
      setDeletedOrderToast(null);
      toast.error(error instanceof Error ? error.message : "Sipariş silinemedi.");
    }
  };

  const undoDeletedOrders = async () => {
    const deleted = deletedOrderToast?.orders;
    if (!deleted?.length) return;
    blockBackgroundRefresh();
    setDeletedOrderToast(null);
    setOrders((current) => [...current, ...deleted.filter((order) => !current.some((row) => row.id === order.id))]);
    try {
      const responses = await Promise.all(deleted.map((order) => fetch(adminApi(`/api/orders/${order.id}`), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: order.status })
      })));
      if (responses.some((response) => !response.ok)) throw new Error("Sipariş geri alınamadı.");
      revalidateSnapshot();
    } catch (error) {
      setOrders((current) => current.filter((order) => !deleted.some((row) => row.id === order.id)));
      toast.error(error instanceof Error ? error.message : "Sipariş geri alınamadı.");
    }
  };

  const submitMoveTable = async () => {
    if (!moveRequest?.from || !moveRequest.to.trim()) return;
    blockBackgroundRefresh();
    const from = moveRequest.from;
    const to = moveRequest.to.trim();
    const previousOrders = orders;
    const previousGroups = tableGroups;
    setMoveRequest(null);
    setSelectedTable(to);
    setOrders((current) => current.map((order) => order.table_no === from ? { ...order, table_no: to, updated_at: new Date().toISOString() } : order));
    setTableGroups(tableGroups.map((group) => {
      if (!group.member_tables.includes(from)) return group;
      const member_tables = group.member_tables.map((table) => table === from ? to : table);
      return { ...group, member_tables, master_table_no: group.master_table_no === from ? to : group.master_table_no };
    }));
    try {
      const response = await fetch(adminApi("/api/tables/move"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ from_table_no: from, to_table_no: to, restaurantSlug })
      });
      if (!response.ok) throw new Error("Masa taşınamadı.");
      revalidateSnapshot();
    } catch (error) {
      setOrders(previousOrders);
      setTableGroups(previousGroups);
      setSelectedTable(from);
      toast.error(error instanceof Error ? error.message : "Masa taşınamadı.");
    }
  };

  const logout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = `/${restaurantSlug}/admin`;
  };

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-primary/15 bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <div className="h-12 w-12 overflow-hidden rounded-full bg-white p-1.5 shadow-[var(--shadow-soft)]">
            <Image src={adminRestaurant.logo} alt={adminRestaurant.name} width={48} height={48} className="h-full w-full object-contain" />
          </div>
          <div className="min-w-0">
            <p className="font-display text-xl font-bold leading-tight text-primary">{adminRestaurant.name}</p>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{roleLabels[role]} paneli</p>
          </div>
          <div className="ml-auto hidden items-center gap-2 sm:flex">
            {role === "mutfak" ? <TabButton active={tab === "orders"} onClick={() => setTab("orders")} icon={<ChefHat className="h-4 w-4" />} label="Mutfak Fişleri" /> : null}
            {role === "bar" ? <TabButton active={tab === "orders"} onClick={() => setTab("orders")} icon={<ChefHat className="h-4 w-4" />} label="Bar Fişleri" /> : null}
            {role !== "mutfak" && role !== "bar" ? (
              <>
                <TabButton active={tab === "orders"} onClick={() => setTab("orders")} icon={<ChefHat className="h-4 w-4" />} label="Siparişler" />
                <TabButton active={tab === "adisyon"} onClick={() => setTab("adisyon")} icon={<BarChart3 className="h-4 w-4" />} label="Adisyon" />
                {role === "admin" || role === "kasiyer" ? <TabButton active={tab === "expenses"} onClick={() => setTab("expenses")} icon={<Wallet className="h-4 w-4" />} label="Harcamalar" /> : null}
              </>
            ) : null}
            {role === "admin" ? (
              <>
                <TabButton active={tab === "kitchen"} onClick={() => setTab("kitchen")} icon={<ChefHat className="h-4 w-4" />} label="Mutfak" />
                <TabButton active={tab === "settings"} onClick={() => setTab("settings")} icon={<Settings className="h-4 w-4" />} label="Ayarlar" />
                <TabButton active={tab === "logs"} onClick={() => setTab("logs")} icon={<History className="h-4 w-4" />} label="Geçmiş" />
              </>
            ) : null}
            {canEditStock ? <TabButton active={tab === "stock"} onClick={() => setTab("stock")} icon={<Package className="h-4 w-4" />} label="Stok" /> : null}
            <a href={`/${restaurantSlug}`} className="rounded-full bg-secondary px-4 py-2 text-sm font-bold text-foreground transition hover:bg-secondary/80">
              Menü
            </a>
            <button onClick={logout} className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary" aria-label="Çıkış">
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="no-scrollbar flex gap-2 overflow-x-auto px-4 pb-3 sm:hidden">
          {role === "mutfak" ? <TabButton active={tab === "orders"} onClick={() => setTab("orders")} icon={<ChefHat className="h-4 w-4" />} label="Mutfak Fişleri" /> : null}
          {role === "bar" ? <TabButton active={tab === "orders"} onClick={() => setTab("orders")} icon={<ChefHat className="h-4 w-4" />} label="Bar Fişleri" /> : null}
          {role !== "mutfak" && role !== "bar" ? <TabButton active={tab === "orders"} onClick={() => setTab("orders")} icon={<ChefHat className="h-4 w-4" />} label="Siparişler" /> : null}
          {role !== "mutfak" && role !== "bar" ? <TabButton active={tab === "adisyon"} onClick={() => setTab("adisyon")} icon={<BarChart3 className="h-4 w-4" />} label="Adisyon" /> : null}
          {role === "admin" || role === "kasiyer" ? <TabButton active={tab === "expenses"} onClick={() => setTab("expenses")} icon={<Wallet className="h-4 w-4" />} label="Harcamalar" /> : null}
          {role === "admin" ? <TabButton active={tab === "kitchen"} onClick={() => setTab("kitchen")} icon={<ChefHat className="h-4 w-4" />} label="Mutfak" /> : null}
          {role === "admin" ? <TabButton active={tab === "settings"} onClick={() => setTab("settings")} icon={<Settings className="h-4 w-4" />} label="Ayarlar" /> : null}
          {role === "admin" ? <TabButton active={tab === "logs"} onClick={() => setTab("logs")} icon={<History className="h-4 w-4" />} label="Geçmiş" /> : null}
          {canEditStock ? <TabButton active={tab === "stock"} onClick={() => setTab("stock")} icon={<Package className="h-4 w-4" />} label="Stok" /> : null}
          <a href={`/${restaurantSlug}`} className="flex h-10 shrink-0 items-center rounded-full bg-secondary px-4 text-sm font-bold text-foreground">
            Menü
          </a>
          <button onClick={logout} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-secondary" aria-label="Çıkış">
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      {tab === "orders" ? (
        <main className="mx-auto max-w-6xl px-4 py-5">
          {station ? (
            <StationOrders orders={orders} station={station} loading={loading} onStatus={(id, status) => updateOrder(id, { status })} onCancelPending={(id) => { void cancelPending(id); }} />
          ) : (
            <>
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <input value={tableFilter} onChange={(event) => setTableFilter(event.target.value)} placeholder="Masa no" inputMode="numeric" className="h-10 w-24 rounded-full border border-border bg-card px-3 text-sm outline-none focus:border-primary" />
              <select value={orderSort} onChange={(event) => setOrderSort(event.target.value as typeof orderSort)} className="h-10 rounded-full border border-border bg-card px-3 text-sm font-semibold outline-none focus:border-primary">
                <option value="table">Masa no</option>
                <option value="last-new">Son Yeni Sipariş</option>
                <option value="first-new">İlk Yeni Sipariş</option>
              </select>
              <button onClick={() => { setMergeMode((value) => !value); setMergeTables([]); }} className={cn("inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-bold", mergeMode ? "bg-primary text-primary-foreground" : "bg-secondary text-foreground")}>
                <Link2 className="h-4 w-4" />
                Masa Birleştir
              </button>
              {mergeMode ? (
                <>
                  <button onClick={saveMerge} disabled={mergeTables.length < 2} className="rounded-full bg-[color:var(--success)] px-4 py-2 text-sm font-bold text-[color:var(--success-foreground)] disabled:opacity-40">
                    Seçilenleri Birleştir ({mergeTables.length})
                  </button>
                  <button onClick={() => { setMergeMode(false); setMergeTables([]); }} className="rounded-full bg-secondary px-4 py-2 text-sm font-bold">Vazgeç</button>
                </>
              ) : null}
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
              {visibleTables.map((table) => {
                const row = activeByTable.get(table);
                const grouped = row && "group" in row ? (row as GroupedOrderView) : null;
                const order: Order | null = grouped ? grouped.order : row ? (row as Order) : null;
                const additional = Boolean(order?.order_type === "additional" || order?.has_new_additional);
                const meta = additional ? { label: "Ek Sipariş", card: "border-emerald-500 bg-emerald-500/10 ring-2 ring-emerald-500/25", chip: "bg-emerald-500 text-white" } : statusMeta[order?.status ?? "empty"];
                const selectedForMerge = mergeTables.includes(table);
                return (
                  <button
                    key={table}
                    onClick={() => {
                      if (mergeMode) {
                        toggleMergeTable(table);
                        return;
                      }
                      if (grouped) setSelectedGroupId(grouped.group.id);
                      else if (order) setSelectedTable(table);
                      else openServiceForTable(table);
                    }}
                    className={cn("min-h-32 rounded-3xl border p-4 text-left shadow-[var(--shadow-soft)] transition active:scale-[0.98]", meta.card, (order?.status === "new" || order?.has_new_additional) && "animate-order-pulse", selectedForMerge && "ring-4 ring-primary")}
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
                        {grouped ? <p className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary"><Link2 className="h-3 w-3" /> {grouped.group.member_tables.join(" + ")}</p> : null}
                        <p className="truncate text-sm font-semibold">{order.items.slice(0, 2).map((item) => `${item.qty}x ${baseName(item.name)}`).join(", ")}</p>
                        <p className="text-xs text-muted-foreground">{displayTime(order.created_at)} · {currency(order.total)}</p>
                      </div>
                    ) : (
                      <p className="mt-4 text-xs text-muted-foreground">Servis eklemek için dokun</p>
                    )}
                  </button>
                );
              })}
            </div>
            </>
          )}
        </main>
      ) : null}

      {tab === "adisyon" ? <RegisterView role={role} restaurantSlug={restaurantSlug} /> : null}
      {tab === "expenses" && (role === "admin" || role === "kasiyer") ? <RegisterView role={role} restaurantSlug={restaurantSlug} standaloneExpenses /> : null}
      {tab === "stock" && canEditStock ? <StockView restaurantSlug={restaurantSlug} /> : null}
      {tab === "settings" && role === "admin" ? <SettingsView settings={settings} onSettings={setSettings} restaurantSlug={restaurantSlug} initialConfig={initialConfig} /> : null}
      {tab === "logs" && role === "admin" ? <LogsView restaurantSlug={restaurantSlug} /> : null}

      {deletedOrderToast ? (
        <div className="fixed bottom-5 right-5 z-[80] flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-sm font-bold shadow-2xl">
          <span>Sipariş silindi.</span>
          <button onClick={undoDeletedOrders} className="rounded-xl bg-primary px-3 py-2 text-primary-foreground">Geri al</button>
        </div>
      ) : null}

      {selectedOrder ? (
        <OrderSheet
          order={selectedOrder}
          additionalOrders={orders.filter((order) => order.table_no === selectedOrder.table_no && order.order_type === "additional")}
          onClose={() => setSelectedTable(null)}
          onStatus={(status) => {
            if (status === "completed" || status === "cancelled") setSelectedTable(null);
            const tableOrders = orders.filter((o) => o.table_no === selectedOrder.table_no);
            const targets = status === "completed" || status === "cancelled"
              ? tableOrders
              : selectedOrder.order_type === "additional" ? tableOrders.filter((o) => o.id === selectedOrder.id) : tableOrders.filter((o) => o.order_type !== "additional");
            void Promise.all(targets.map((o) => updateOrder(o.id, { status })));
          }}
          onPayment={(type) => payment(selectedOrder, type)}
          onCancelPending={() => { void cancelPending(selectedOrder.id); }}
          onAdditionalStatus={(id, status) => { void updateOrder(id, { status }); }}
          onAdditionalCancel={(id) => { void updateOrder(id, { status: "cancelled" }); }}
          onUndoPayment={() => {
            const tableOrders = orders.filter((o) => o.table_no === selectedOrder.table_no);
            const target = [...tableOrders].reverse().find((o) => o.payments.length > 0);
            if (target) undoPayment(target.id);
          }}
          onDelete={() => deleteOrders(orders.filter((o) => o.table_no === selectedOrder.table_no))}
          onItem={mutateItem}
          onAddService={() => openServiceForTable(selectedOrder.table_no)}
          onMove={() => setMoveRequest({ from: selectedOrder.table_no, to: "" })}
          onNote={(note) => updateOrderNote(selectedOrder.id, note)}
          loadingActions={loadingActions}
        />
      ) : null}

      {selectedGroup ? (
        <OrderSheet
          order={selectedGroup.order}
          additionalOrders={orders.filter((order) => selectedGroup.group.member_tables.includes(order.table_no) && order.order_type === "additional")}
          groupMembers={selectedGroup.group.member_tables}
          onSplit={() => splitGroup(selectedGroup.group.id)}
          onClose={() => setSelectedGroupId(null)}
          onStatus={(status) => { if (status === "completed" || status === "cancelled") setSelectedGroupId(null); void groupStatus(selectedGroup, status); }}
          onPayment={(type) => groupPayment(selectedGroup, type)}
          onCancelPending={() => { void Promise.all(selectedGroup.memberOrderIds.map((id) => cancelPending(id))); }}
          onAdditionalStatus={(id, status) => { void updateOrder(id, { status }); }}
          onAdditionalCancel={(id) => { void updateOrder(id, { status: "cancelled" }); }}
          onUndoPayment={() => undoGroupPayment(selectedGroup)}
          onDelete={() => deleteOrders(orders.filter((order) => selectedGroup.memberOrderIds.includes(order.id)))}
          onItem={groupItem}
          onAddService={() => openServiceForGroup(selectedGroup)}
          onNote={async (note) => (await Promise.all(selectedGroup.memberOrderIds.map((id) => updateOrderNote(id, note)))).every(Boolean)}
          groupId={selectedGroup.group.id}
          loadingActions={loadingActions}
        />
      ) : null}

      {paymentRequest ? (
        <PaymentModal
          request={paymentRequest}
          onChange={(patch) => setPaymentRequest((current) => (current ? { ...current, ...patch } : current))}
          onClose={() => setPaymentRequest(null)}
          onSubmit={submitPayment}
          loading={loadingActions["submit-payment"]}
        />
      ) : null}

      {serviceTarget ? (
        <AddServiceModal
          target={serviceTarget}
          products={products}
          orders={orders}
          categories={adminCategories}
          onClose={() => setServiceTarget(null)}
          onAdd={addServiceProduct}
        />
      ) : null}

      {tab === "kitchen" && role === "admin" ? <main className="mx-auto max-w-6xl px-4 py-5"><StationOrders orders={orders} station="kitchen" loading={loading} onStatus={(id, status) => updateOrder(id, { status })} onCancelPending={(id) => { void cancelPending(id); }} /></main> : null}

      {moveRequest ? (
        <MoveTableModal
          request={moveRequest}
          onChange={(to) => setMoveRequest((current) => current ? { ...current, to } : current)}
          onClose={() => setMoveRequest(null)}
          onSubmit={submitMoveTable}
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

function RefreshIndicator({ visible }: { visible: boolean }) {
  if (!visible) return null;
  return (
    <span className="pointer-events-none absolute right-4 top-4 z-10 inline-flex items-center justify-center rounded-full border border-border bg-card/90 p-1.5 text-muted-foreground shadow-sm" aria-label="Güncelleniyor">
      <Loader2 className="h-3.5 w-3.5 animate-spin" />
    </span>
  );
}

function StockView({ restaurantSlug }: { restaurantSlug: string }) {
  const queryClient = useQueryClient();
  const stockQuery = useQuery({
    queryKey: ["stock-items", restaurantSlug],
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const response = await fetch(`/api/stock?restaurant=${encodeURIComponent(restaurantSlug)}`, { cache: "no-store" });
      if (!response.ok) throw new Error("Stok verileri alınamadı.");
      return ((await response.json()) as { stockItems: StockItem[] }).stockItems;
    }
  });
  const categoryQuery = useQuery({
    queryKey: ["stock-categories", restaurantSlug],
    queryFn: async () => {
      const response = await fetch(`/api/stock/categories?restaurant=${encodeURIComponent(restaurantSlug)}`, { cache: "no-store" });
      if (!response.ok) throw new Error("Stok kategorileri alınamadı.");
      return ((await response.json()) as { categories: StockCategory[] }).categories;
    }
  });
  const [search, setSearch] = useState("");
  const [stockCategoryFilter, setStockCategoryFilter] = useState("all");
  const [editing, setEditing] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StockItem | null>(null);
  const [newCategory, setNewCategory] = useState("");
  const [form, setForm] = useState({ name: "", category: "Genel", unit: "adet", quantity: "", order_quantity: "", minimum_quantity: "" });
  const items = stockQuery.data ?? [];
  const categories = categoryQuery.data ?? [];
  const categoryOptions = Array.from(new Set(["Genel", ...categories.map((category) => category.name)]));
  const normalizedSearch = search.trim().toLocaleLowerCase("tr-TR");
  const visibleItems = items.filter((item) => (stockCategoryFilter === "all" || item.category === stockCategoryFilter) && (!normalizedSearch || `${item.name} ${item.unit}`.toLocaleLowerCase("tr-TR").includes(normalizedSearch)));

  const resetForm = () => {
    setEditing(null);
    setForm({ name: "", category: categoryOptions[0] ?? "Genel", unit: "adet", quantity: "", order_quantity: "", minimum_quantity: "" });
  };

  const save = () => {
    const name = form.name.trim();
    const quantity = Number(form.quantity.replace(",", "."));
    const order_quantity = Number(form.order_quantity.replace(",", ".") || 0);
    const minimum_quantity = Number(form.minimum_quantity.replace(",", ".") || 0);
    if (!name || !Number.isFinite(quantity) || quantity < 0 || !Number.isFinite(order_quantity) || order_quantity < 0 || !Number.isFinite(minimum_quantity) || minimum_quantity < 0) {
      toast.error("Malzeme adı ve geçerli miktarlar gerekli.");
      return;
    }
    const previous = items;
    const now = new Date().toISOString();
    const optimistic: StockItem = {
      id: editing ?? `optimistic:${Date.now()}`,
      name,
      category: form.category.trim() || "Genel",
      unit: form.unit.trim() || "adet",
      quantity,
      order_quantity,
      minimum_quantity,
      created_at: editing ? (items.find((item) => item.id === editing)?.created_at ?? now) : now,
      updated_at: now
    };
    queryClient.setQueryData<StockItem[]>(["stock-items", restaurantSlug], (current) => editing ? (current ?? []).map((item) => item.id === editing ? optimistic : item) : [optimistic, ...(current ?? [])]);
    resetForm();
    void (async () => {
      try {
        const response = await fetch("/api/stock", {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: editing ?? undefined, name, category: optimistic.category, unit: optimistic.unit, quantity, order_quantity, minimum_quantity, restaurantSlug })
        });
        const payload = (await response.json().catch(() => ({}))) as { stockItem?: StockItem; error?: string };
        if (!response.ok || !payload.stockItem) throw new Error(payload.error ?? "Stok malzemesi kaydedilemedi.");
        queryClient.setQueryData<StockItem[]>(["stock-items", restaurantSlug], (current) => editing ? (current ?? []).map((item) => item.id === editing ? payload.stockItem! : item) : (current ?? []).map((item) => item.id === optimistic.id ? payload.stockItem! : item));
        void queryClient.invalidateQueries({ queryKey: ["stock-items", restaurantSlug], refetchType: "none" });
      } catch (error) {
        queryClient.setQueryData(["stock-items", restaurantSlug], previous);
        toast.error(error instanceof Error ? error.message : "Stok malzemesi kaydedilemedi.");
      }
    })();
  };

  const addCategory = () => {
    const name = newCategory.trim();
    if (!name) return;
    const optimistic: StockCategory = { id: `optimistic:${Date.now()}`, name, created_at: new Date().toISOString() };
    queryClient.setQueryData<StockCategory[]>(["stock-categories", restaurantSlug], (current) => [...(current ?? []), optimistic]);
    setForm((current) => ({ ...current, category: name }));
    setNewCategory("");
    void (async () => {
      try {
        const response = await fetch("/api/stock/categories", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, restaurantSlug }) });
        const payload = (await response.json().catch(() => ({}))) as { category?: StockCategory; error?: string };
        if (!response.ok || !payload.category) throw new Error(payload.error ?? "Stok kategorisi oluşturulamadı.");
        queryClient.setQueryData<StockCategory[]>(["stock-categories", restaurantSlug], (current) => (current ?? []).map((category) => category.id === optimistic.id ? payload.category! : category));
      } catch (error) {
        queryClient.setQueryData<StockCategory[]>(["stock-categories", restaurantSlug], (current) => (current ?? []).filter((category) => category.id !== optimistic.id));
        toast.error(error instanceof Error ? error.message : "Stok kategorisi oluşturulamadı.");
      }
    })();
  };

  const remove = () => {
    const target = deleteTarget;
    if (!target) return;
    setDeleteTarget(null);
    const previous = items;
    queryClient.setQueryData<StockItem[]>(["stock-items", restaurantSlug], (current) => (current ?? []).filter((item) => item.id !== target.id));
    void (async () => {
      try {
        const response = await fetch(`/api/stock?id=${encodeURIComponent(target.id)}&restaurant=${encodeURIComponent(restaurantSlug)}`, { method: "DELETE" });
        if (!response.ok) throw new Error("Stok malzemesi silinemedi.");
        void queryClient.invalidateQueries({ queryKey: ["stock-items", restaurantSlug], refetchType: "none" });
      } catch (error) {
        queryClient.setQueryData(["stock-items", restaurantSlug], previous);
        toast.error(error instanceof Error ? error.message : "Stok malzemesi silinemedi.");
      }
    })();
  };

  const edit = (item: StockItem) => {
    setEditing(item.id);
    setForm({ name: item.name, category: item.category, unit: item.unit, quantity: String(item.quantity), order_quantity: String(item.order_quantity), minimum_quantity: String(item.minimum_quantity) });
  };

  return (
    <main className="mx-auto max-w-6xl px-4 py-5">
      <RefreshIndicator visible={stockQuery.isFetching && Boolean(stockQuery.data)} />
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold text-primary">Stok Takibi</h1>
          <p className="mt-1 text-sm text-muted-foreground">Ana malzemeleri ve kritik stok seviyelerini takip edin.</p>
        </div>
        <div className="flex w-full gap-2 sm:w-auto">
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Ürün ara" className="h-11 min-w-0 flex-1 rounded-xl border border-border bg-card px-3 text-sm outline-none focus:border-primary sm:w-64" />
          <button onClick={() => downloadRowsAsCsv("stok.csv", [["Malzeme", "Kategori", "Birim", "Mevcut", "Sipariş edilecek", "Kritik seviye"], ...items.map((item) => [item.name, item.category, item.unit, item.quantity, item.order_quantity, item.minimum_quantity])])} className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-secondary px-3 text-xs font-bold"><Download className="h-3.5 w-3.5" /> Excel</button>
        </div>
      </div>
      <div className="mb-4 flex flex-wrap gap-2 rounded-2xl border border-border bg-card p-4 shadow-[var(--shadow-soft)]">
        <input value={newCategory} onChange={(event) => setNewCategory(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addCategory(); } }} placeholder="Yeni stok kategorisi (Balık, Sos...)" className="h-10 min-w-56 flex-1 rounded-lg border border-border bg-background px-3 text-sm" />
        <button type="button" onClick={addCategory} className="h-10 rounded-lg bg-secondary px-4 text-sm font-bold">Kategori Ekle</button>
      </div>
      <div className="mb-4 flex flex-wrap gap-2 rounded-2xl border border-border bg-card p-3 shadow-[var(--shadow-soft)]">
        <button type="button" onClick={() => setStockCategoryFilter("all")} className={cn("rounded-full px-3 py-1.5 text-xs font-bold", stockCategoryFilter === "all" ? "bg-primary text-primary-foreground" : "bg-secondary")}>Tümü ({items.length})</button>
        {categoryOptions.map((category) => <button type="button" key={category} onClick={() => setStockCategoryFilter(category)} className={cn("rounded-full px-3 py-1.5 text-xs font-bold", stockCategoryFilter === category ? "bg-primary text-primary-foreground" : "bg-secondary")}>{category} ({items.filter((item) => item.category === category).length})</button>)}
      </div>
      <form onSubmit={(event) => { event.preventDefault(); save(); }} className="mb-4 grid gap-2 rounded-2xl border border-border bg-card p-4 shadow-[var(--shadow-soft)] sm:grid-cols-[minmax(0,1fr)_140px_110px_110px_130px_120px_auto]">
        <input value={form.name} onChange={(event) => setForm((value) => ({ ...value, name: event.target.value }))} placeholder="Malzeme adı (ör. Domates)" className="h-10 rounded-lg border border-border bg-background px-3 text-sm" />
        <select value={form.category} onChange={(event) => setForm((value) => ({ ...value, category: event.target.value }))} className="h-10 rounded-lg border border-border bg-background px-3 text-sm">
          {categoryOptions.map((category) => <option key={category} value={category}>{category}</option>)}
        </select>
        <input value={form.unit} onChange={(event) => setForm((value) => ({ ...value, unit: event.target.value }))} placeholder="Birim" className="h-10 rounded-lg border border-border bg-background px-3 text-sm" />
        <input value={form.quantity} onChange={(event) => setForm((value) => ({ ...value, quantity: event.target.value }))} placeholder="Miktar" inputMode="decimal" className="h-10 rounded-lg border border-border bg-background px-3 text-sm" />
        <input value={form.order_quantity} onChange={(event) => setForm((value) => ({ ...value, order_quantity: event.target.value }))} placeholder="Sipariş edilecek" inputMode="decimal" className="h-10 rounded-lg border border-border bg-background px-3 text-sm" />
        <input value={form.minimum_quantity} onChange={(event) => setForm((value) => ({ ...value, minimum_quantity: event.target.value }))} placeholder="Kritik seviye" inputMode="decimal" className="h-10 rounded-lg border border-border bg-background px-3 text-sm" />
        <div className="flex gap-2"><button type="submit" className="h-10 rounded-lg bg-primary px-4 text-sm font-bold text-primary-foreground">{editing ? "Güncelle" : "Ekle"}</button>{editing ? <button type="button" onClick={resetForm} className="h-10 rounded-lg bg-secondary px-3 text-sm font-bold">Vazgeç</button> : null}</div>
      </form>
      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-[var(--shadow-soft)]">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-left text-sm">
            <thead className="border-b border-border bg-secondary/50 text-xs uppercase tracking-wider text-muted-foreground"><tr><th className="px-4 py-3">Malzeme</th><th className="px-4 py-3">Kategori</th><th className="px-4 py-3">Mevcut</th><th className="px-4 py-3">Sipariş edilecek</th><th className="px-4 py-3">Kritik seviye</th><th className="px-4 py-3">Durum</th><th className="px-4 py-3 text-right">İşlem</th></tr></thead>
            <tbody className="divide-y divide-border">
              {visibleItems.map((item) => {
                const state = item.quantity <= 0 ? "out" : item.quantity <= item.minimum_quantity ? "low" : "in_stock";
                return <tr key={item.id} className="transition hover:bg-secondary/30"><td className="px-4 py-3 font-bold">{item.name}</td><td className="px-4 py-3"><span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary">{item.category}</span></td><td className="px-4 py-3 font-semibold tabular-nums">{item.quantity} {item.unit}</td><td className="px-4 py-3 font-semibold text-primary tabular-nums">{item.order_quantity} {item.unit}</td><td className="px-4 py-3 text-muted-foreground tabular-nums">{item.minimum_quantity} {item.unit}</td><td className="px-4 py-3"><span className={cn("inline-flex rounded-full px-2.5 py-1 text-xs font-bold", state === "out" ? "bg-destructive/10 text-destructive" : state === "low" ? "bg-amber-500/15 text-amber-700" : "bg-[color:var(--success)]/15 text-[color:var(--success)]")}>{state === "in_stock" ? "Stokta" : state === "low" ? "Az kaldı" : "Tükendi"}</span></td><td className="px-4 py-3"><div className="flex justify-end gap-2"><button onClick={() => edit(item)} className="inline-flex items-center gap-1 rounded-lg bg-secondary px-3 py-2 text-xs font-bold"><Pencil className="h-3.5 w-3.5" /> Düzenle</button><button onClick={() => setDeleteTarget(item)} className="inline-flex items-center gap-1 rounded-lg bg-destructive/10 px-3 py-2 text-xs font-bold text-destructive"><Trash2 className="h-3.5 w-3.5" /> Sil</button></div></td></tr>;
              })}
            </tbody>
          </table>
        </div>
        <ul className="hidden">
          {visibleItems.map((item) => {
            const state = item.quantity <= 0 ? "out" : item.quantity <= item.minimum_quantity ? "low" : "in_stock";
            return (
              <li key={item.id} className="grid gap-3 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-primary">{item.category}</p>
                  <p className="truncate font-bold">{item.name}</p>
                  <p className="text-xs text-muted-foreground">{item.quantity} {item.unit} · {state === "in_stock" ? "Stokta" : state === "low" ? "Az kaldı" : "Tükendi"}</p>
                  <p className="mt-1 text-xs font-semibold text-primary">Sipariş edilecek: {item.order_quantity} {item.unit}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <span className={cn("inline-flex h-9 items-center rounded-lg px-3 text-xs font-bold", state === "out" ? "bg-destructive/10 text-destructive" : state === "low" ? "bg-amber-500/15 text-amber-700" : "bg-[color:var(--success)]/15 text-[color:var(--success)]")}>{state === "in_stock" ? "Stokta" : state === "low" ? "Az kaldı" : "Tükendi"}</span>
                  <button onClick={() => edit(item)} className="inline-flex h-9 items-center gap-1 rounded-lg bg-secondary px-3 text-xs font-bold"><Pencil className="h-3.5 w-3.5" /> Düzenle</button>
                  <button onClick={() => setDeleteTarget(item)} className="inline-flex h-9 items-center gap-1 rounded-lg bg-destructive/10 px-3 text-xs font-bold text-destructive"><Trash2 className="h-3.5 w-3.5" /> Sil</button>
                </div>
              </li>
            );
          })}
        </ul>
        {!visibleItems.length ? <p className="p-6 text-center text-sm text-muted-foreground">Stok malzemesi bulunamadı.</p> : null}
      </div>
      {deleteTarget ? <ConfirmModal title="Stok malzemesini sil" message={`${deleteTarget.name} stok listesinden kaldırılacak.`} confirmLabel="Sil" onCancel={() => setDeleteTarget(null)} onConfirm={remove} /> : null}
    </main>
  );
}

function StationOrders({ orders, station, loading, onStatus, onCancelPending }: { orders: Order[]; station: "kitchen" | "bar"; loading: boolean; onStatus: (id: string, status: OrderStatus) => void; onCancelPending?: (id: string) => void }) {
  const title = station === "kitchen" ? "Mutfak Fişleri" : "Bar Fişleri";
  const visibleOrders = station === "kitchen"
    ? orders.filter((order) => ["approved", "ready"].includes(order.status))
    : orders;
  return (
    <div className="space-y-4">
      <h1 className="font-display text-3xl font-bold text-primary">{title}</h1>
      {loading ? <p className="text-sm text-muted-foreground">Yükleniyor...</p> : null}
      <div className="grid gap-3 md:grid-cols-2">
        {visibleOrders.map((order) => {
          const items = order.items.filter((item) => item.station === station);
          const pending = order.pending_additional_items ?? [];
          if (!items.length && !pending.length) return null;
          const updated = pending.length > 0;
          const isAdditional = order.order_type === "additional";
          return (
            <article key={order.id} className={cn("rounded-3xl border p-4 shadow-[var(--shadow-soft)]", order.status === "approved" || updated ? cn("animate-order-pulse", isAdditional ? "border-emerald-500 bg-emerald-500/10 ring-2 ring-emerald-500/25" : "border-[color:var(--success)] bg-[color:var(--success)]/10 ring-2 ring-[color:var(--success)]/25") : "border-border bg-card")}>
               <header className="mb-3 flex items-center justify-between">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Masa</p>
                  <p className="font-display text-4xl font-bold text-primary">{order.table_no}</p>
                </div>
                <span className={cn("rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wider", order.status === "approved" ? (isAdditional ? "bg-emerald-500 text-white" : "bg-[color:var(--success)] text-[color:var(--success-foreground)]") : statusMeta[order.status].chip)}>{isAdditional ? "Ek Sipariş" : order.status === "approved" ? "Yeni Sipariş" : statusMeta[order.status].label}</span>
               </header>
              {order.note ? <p className="mb-2 rounded-xl border border-primary/20 bg-primary/5 px-3 py-2 text-sm font-semibold"><span className="text-primary">Sipariş Notu:</span> {order.note}</p> : null}
              {pending.length ? (
                <section className="mb-2 rounded-2xl border border-primary/20 bg-card/70 p-3">
                  <p className="mb-2 text-xs font-bold uppercase tracking-wider text-primary">Sipariş güncellendi</p>
                  <ItemList items={pending} readonly delta />
                  <button onClick={() => onStatus(order.id, "approved")} className="mt-2 h-10 w-full rounded-xl bg-primary text-sm font-bold text-primary-foreground">Güncellemeyi Onayla</button>
                  {onCancelPending ? <button onClick={() => onCancelPending(order.id)} className="mt-2 h-10 w-full rounded-xl bg-secondary text-sm font-bold text-foreground">Güncellemeyi İptal Et</button> : null}
                </section>
              ) : null}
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
                <button onClick={() => onStatus(order.id, "approved")} className="mt-4 h-11 w-full rounded-xl bg-primary text-sm font-bold text-primary-foreground">
                  Onayla → Hazırlanıyor
                </button>
              ) : null}
              {order.status === "approved" ? (
                <button onClick={() => onStatus(order.id, "ready")} className="mt-4 h-11 w-full rounded-xl bg-sky-500 text-sm font-bold text-white">
                  Hazırla → Mutfakta Hazır
                </button>
              ) : null}
            </article>
          );
        })}
      </div>
    </div>
  );
}

function MoveTableModal({
  request,
  onChange,
  onClose,
  onSubmit
}: {
  request: { from: string; to: string };
  onChange: (to: string) => void;
  onClose: () => void;
  onSubmit: () => void;
}) {
  return (
    <div className="fixed inset-0 z-[80] flex items-end bg-black/50 sm:items-center sm:justify-center">
      <button className="absolute inset-0 cursor-default" onClick={onClose} aria-label="Kapat" />
      <article className="relative w-full rounded-t-3xl bg-card p-5 shadow-2xl sm:max-w-sm sm:rounded-3xl">
        <header className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Masa Taşı</p>
            <h2 className="mt-1 font-display text-3xl font-bold text-primary">Masa {request.from}</h2>
          </div>
          <button onClick={onClose} className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary" aria-label="Kapat">
            <X className="h-5 w-5" />
          </button>
        </header>
        <label className="mt-5 grid gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Yeni masa</span>
          <input autoFocus value={request.to} onChange={(event) => onChange(event.target.value)} className="h-12 rounded-xl border border-border bg-background px-3 text-lg font-bold outline-none focus:border-primary" />
        </label>
        <div className="mt-5 grid grid-cols-2 gap-2">
          <button onClick={onClose} className="h-12 rounded-xl bg-secondary text-sm font-bold text-foreground">Vazgeç</button>
          <button onClick={onSubmit} disabled={!request.to.trim() || request.to.trim() === request.from} className="h-12 rounded-xl bg-primary text-sm font-bold text-primary-foreground disabled:opacity-40">Taşı</button>
        </div>
      </article>
    </div>
  );
}

function PaymentModal({
  request,
  onChange,
  onClose,
  onSubmit,
  loading
}: {
  request: PaymentRequest;
  onChange: (patch: Partial<PaymentRequest>) => void;
  onClose: () => void;
  onSubmit: () => void;
  loading?: boolean;
}) {
  const splitAmounts = request.splitAmounts;
  const amounts = (splitAmounts.length ? splitAmounts : [request.amount]).map((value) => Number(value));
  const totalAmount = Number(amounts.reduce((sum, value) => sum + (Number.isFinite(value) ? value : 0), 0).toFixed(2));
  const invalid = amounts.some((value) => !Number.isFinite(value) || value <= 0) || totalAmount <= 0 || totalAmount > request.max + 0.001;
  const setAmount = (value: number) => onChange({ amount: String(Number(value.toFixed(2))), splitAmounts: [] });
  const splitEvenly = (count: number) => {
    const base = Math.floor((request.max / count) * 100) / 100;
    const values = Array.from({ length: count }, () => base);
    values[count - 1] = Number((request.max - base * (count - 1)).toFixed(2));
    onChange({ amount: String(request.max), splitAmounts: values.map((value) => String(value)) });
  };
  const updateSplitAmount = (index: number, value: string) => {
    const next = splitAmounts.map((amount, rowIndex) => (rowIndex === index ? value.replace(",", ".") : amount));
    onChange({ amount: String(Number(next.reduce((sum, amount) => sum + (Number(amount) || 0), 0).toFixed(2))), splitAmounts: next });
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-end bg-black/50 sm:items-center sm:justify-center">
      <button className="absolute inset-0 cursor-default" onClick={onClose} aria-label="Geri dön" />
      <article className="relative w-full rounded-t-3xl bg-card p-5 shadow-2xl sm:max-w-md sm:rounded-3xl">
        <header className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{request.type === "cash" ? "Nakit Ödeme" : "Kart Ödeme"}</p>
            <h2 className="mt-1 font-display text-3xl font-bold text-primary">{request.title}</h2>
          </div>
          <button onClick={onClose} className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary" aria-label="Geri dön">
            <X className="h-5 w-5" />
          </button>
        </header>

        {splitAmounts.length ? (
          <section className="mt-5 grid gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Kişi Tutarları</span>
            <div className="grid max-h-[34vh] gap-2 overflow-y-auto pr-1">
              {splitAmounts.map((value, index) => (
                <label key={index} className="grid grid-cols-[88px_1fr] items-center gap-2 rounded-2xl border border-border bg-background p-2">
                  <span className="pl-2 text-sm font-bold text-muted-foreground">{index + 1}. kişi</span>
                  <input
                     disabled={loading}
                    value={value}
                    onChange={(event) => updateSplitAmount(index, event.target.value)}
                    inputMode="decimal"
                    className="h-11 rounded-xl border border-border bg-card px-3 text-right text-lg font-extrabold tabular-nums outline-none focus:border-primary"
                  />
                </label>
              ))}
            </div>
          </section>
        ) : (
          <label className="mt-5 grid gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Ödeme tutarı</span>
            <input
              disabled={loading}
              value={request.amount}
              onChange={(event) => onChange({ amount: event.target.value.replace(",", "."), splitAmounts: [] })}
              inputMode="decimal"
              className="h-14 rounded-2xl border border-border bg-background px-4 text-2xl font-extrabold tabular-nums outline-none focus:border-primary"
            />
          </label>
        )}

        <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
          <div className="rounded-2xl bg-secondary p-3">
            <span className="block font-semibold text-muted-foreground">Kalan</span>
            <span className="font-extrabold">{currency(request.max)}</span>
          </div>
          <div className="rounded-2xl bg-secondary p-3 text-right">
            <span className="block font-semibold text-muted-foreground">Alınacak</span>
            <span className="font-extrabold">{currency(totalAmount)}</span>
          </div>
        </div>

        <section className="mt-4 rounded-2xl border border-border bg-background p-3">
          <div className="mb-3 flex items-center justify-between gap-3">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Hesabı Böl</span>
            <button onClick={() => setAmount(request.max)} disabled={loading} className="rounded-full bg-secondary px-3 py-1 text-xs font-bold disabled:opacity-40">
              Tamamı
            </button>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {[2, 3, 4, 5].map((count) => (
              <button
                key={count}
                onClick={() => splitEvenly(count)}
                disabled={loading}
                className="h-10 rounded-xl bg-secondary text-sm font-bold text-foreground disabled:opacity-40"
              >
                {count} kişi
              </button>
            ))}
          </div>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {[25, 50, 75].map((percent) => (
              <button
                key={percent}
                onClick={() => setAmount((request.max * percent) / 100)}
                disabled={loading}
                className="h-10 rounded-xl bg-secondary text-sm font-bold text-foreground disabled:opacity-40"
              >
                %{percent}
              </button>
            ))}
          </div>
        </section>

        <div className="mt-5 grid grid-cols-2 gap-2">
          <button onClick={onClose} disabled={loading} className="h-12 rounded-xl bg-secondary text-sm font-bold text-foreground disabled:opacity-40">
            Geri Dön
          </button>
          <button onClick={onSubmit} disabled={invalid || loading} className="h-12 rounded-xl bg-primary text-sm font-bold text-primary-foreground disabled:opacity-40 flex items-center justify-center gap-2">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Ödemeyi Kaydet
          </button>
        </div>
      </article>
    </div>
  );
}

function AddServiceModal({
  target,
  products,
  orders,
  categories: availableCategories,
  onClose,
  onAdd
}: {
  target: ServiceTarget;
  products: Product[];
  orders: Order[];
  categories: RestaurantConfig["categories"];
  onClose: () => void;
  onAdd: (product: Product) => Promise<void>;
}) {
  const [query, setQuery] = useState("");
  const addedQuantities = useMemo(() => {
    const quantities = new Map<string, number>();
    for (const order of orders) {
      if (order.table_no !== target.table_no || !["new", "approved", "ready", "served"].includes(order.status)) continue;
      for (const item of [...order.items, ...(order.pending_additional_items ?? [])]) quantities.set(item.productId, (quantities.get(item.productId) ?? 0) + item.qty);
    }
    return quantities;
  }, [orders, target.table_no]);
  const normalizedQuery = query.trim().toLocaleLowerCase("tr-TR");
  const visibleProducts = products.filter((product) => {
    if (!normalizedQuery) return true;
    return `${product.name} ${product.description}`.toLocaleLowerCase("tr-TR").includes(normalizedQuery);
  });

  const add = (product: Product) => {
    void onAdd(product);
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-end bg-black/50 sm:items-center sm:justify-center">
      <button className="absolute inset-0 cursor-default" onClick={onClose} aria-label="Kapat" />
      <article className="relative max-h-[92vh] w-full overflow-hidden rounded-t-3xl bg-card shadow-2xl sm:max-w-3xl sm:rounded-3xl">
        <header className="flex items-center gap-3 border-b border-border bg-card px-5 py-4">
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Masa Aç / Sipariş Ekle</p>
            <h2 className="truncate font-display text-2xl font-bold text-primary">{target.title}</h2>
          </div>
          <button onClick={onClose} className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary" aria-label="Kapat">
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="border-b border-border p-4">
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Ürün ara"
            className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary"
          />
        </div>

        <div className="max-h-[68vh] overflow-y-auto p-4">
          <div className="space-y-5">
            {availableCategories.map((category) => {
              const rows = visibleProducts.filter((product) => product.category === category.id);
              if (!rows.length) return null;
              return (
                <section key={category.id}>
                  <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">{category.label}</h3>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {rows.map((product) => {
                      const disabled = isAvailabilityDisabled(product.availability);
                      const stockOut = product.stockState === "out";
                      const unavailable = disabled || stockOut;
                      return (
                        <button
                          key={product.id}
                          onClick={() => add(product)}
                          disabled={unavailable}
                          className={cn(
                            "grid min-h-24 grid-cols-[72px_1fr_auto] gap-3 rounded-2xl border border-border bg-background p-2 text-left transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45",
                            !unavailable && "hover:border-primary/50 hover:bg-primary/5"
                          )}
                        >
                          <Image src={product.image} alt={product.name} width={72} height={72} className="h-[72px] w-[72px] rounded-xl object-cover" />
                          <span className="min-w-0 self-center">
                            <span className="block font-bold leading-snug">{product.name}</span>
                            <span className="mt-1 line-clamp-2 block text-xs text-muted-foreground">{product.description}</span>
                            {addedQuantities.get(product.id) ? <span className="mt-1 block text-xs font-bold text-primary">{addedQuantities.get(product.id)} eklendi</span> : null}
                            {product.stockState === "low" ? <span className="mt-1 inline-flex rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-700">Az kaldı</span> : null}
                            {unavailable ? <span className="mt-1 inline-flex rounded-full bg-destructive/10 px-2 py-0.5 text-[10px] font-bold text-destructive">Kapalı</span> : null}
                          </span>
                          <span className="self-center text-right">
                            <span className="block whitespace-nowrap text-sm font-black text-primary">{currency(product.price)}</span>
                            <span className="mt-2 inline-flex h-8 w-8 items-center justify-center rounded-full bg-secondary">
                              <Plus className="h-4 w-4" />
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      </article>
    </div>
  );
}

function OrderSheet({
  order,
  additionalOrders = [],
  groupMembers,
  onSplit,
  onClose,
  onStatus,
  onPayment,
  onUndoPayment,
  onCancelPending,
  onAdditionalStatus,
  onAdditionalCancel,
  onDelete,
  onItem,
  onAddService,
  onMove,
  onNote,
  groupId,
  loadingActions = {}
}: {
  order: Order;
  additionalOrders?: Order[];
  groupMembers?: string[];
  onSplit?: () => void;
  onClose: () => void;
  onStatus: (status: OrderStatus) => void;
  onPayment: (type: PaymentType) => void;
  onUndoPayment?: () => void;
  onCancelPending?: () => void;
  onAdditionalStatus?: (id: string, status: OrderStatus) => void;
  onAdditionalCancel?: (id: string) => void;
  onDelete: () => void;
  onItem: (orderId: string, itemId: string, action: string, flag?: ItemFlag | null) => void;
  onAddService?: () => void;
  onMove?: () => void;
  onNote?: (note: string) => void | Promise<boolean>;
  groupId?: string;
  loadingActions?: Record<string, boolean>;
}) {
  const paid = order.payments.reduce((sum, row) => sum + Number(row.amount), 0);
  const remaining = Math.max(0, Number((order.total - paid).toFixed(2)));
  const pending = order.pending_additional_items ?? [];
  const pendingAdditionalOrders = additionalOrders.filter((additional) => additional.status === "new");
  const processedAdditionalOrders = additionalOrders.filter((additional) => !["new", "cancelled", "completed"].includes(additional.status));
  const hasPendingAdditional = pending.length > 0 || pendingAdditionalOrders.length > 0;
  const [closeOrderConfirmOpen, setCloseOrderConfirmOpen] = useState(false);
  const [deleteOrderConfirmOpen, setDeleteOrderConfirmOpen] = useState(false);
  const [note, setNote] = useState(order.note ?? "");
  const [noteSaveState, setNoteSaveState] = useState<"idle" | "saved">("idle");

  useEffect(() => {
    setNote(order.note ?? "");
    setNoteSaveState("idle");
  }, [order.note]);

  const isStatusLoading = groupId 
    ? (loadingActions[`group-status-${groupId}`] ?? false)
    : (loadingActions[`order-status-${order.id}`] ?? false);

  const isUndoLoading = groupId
    ? (loadingActions[`undo-group-payment-${groupId}`] ?? false)
    : (loadingActions[`undo-payment-${order.id}`] ?? false);

  const isSplitLoading = groupId && (loadingActions[`split-group-${groupId}`] ?? false);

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
            <select value={order.status} onChange={(event) => onStatus(event.target.value as OrderStatus)} disabled={isStatusLoading} aria-label="Sipariş durumu" className={cn("rounded-full border-0 px-3 py-1 text-xs font-bold uppercase tracking-wider outline-none", statusMeta[order.status].chip)}>
              {editableOrderStatuses.map((status) => <option key={status} value={status}>{statusMeta[status].label}</option>)}
            </select>
            <p className="mt-1 text-xs text-muted-foreground">{displayTime(order.created_at)} · {order.items.reduce((sum, item) => sum + item.qty, 0)} ürün</p>
          </div>
          {groupMembers?.length ? <p className="hidden rounded-full bg-primary/10 px-2 py-1 text-[10px] font-bold text-primary sm:inline-flex"><Link2 className="mr-1 h-3 w-3" /> {groupMembers.join(" + ")}</p> : null}
          {onSplit ? (
            <button onClick={onSplit} disabled={isSplitLoading || false} className="hidden h-10 items-center gap-2 rounded-full bg-secondary px-3 text-xs font-bold sm:flex disabled:opacity-40">
              {isSplitLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Unlink className="h-4 w-4" />}
              Ayır
            </button>
          ) : null}
          <button onClick={onClose} className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary">
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="space-y-4 p-5">
          {pending.length ? (
            <section className="rounded-2xl border border-[color:var(--success)]/30 bg-[color:var(--success)]/10 p-4">
              <h3 className="mb-3 text-sm font-bold uppercase tracking-wider text-[color:var(--success)]">Onay Bekleyen Ek Sipariş</h3>
              <ItemList items={pending} readonly delta />
              {onCancelPending ? <button onClick={onCancelPending} disabled={isStatusLoading} className="mt-3 h-11 w-full rounded-xl bg-secondary text-sm font-bold text-foreground">Değişiklikleri İptal Et</button> : null}
              <button onClick={() => onStatus("approved")} disabled={isStatusLoading} className="mt-3 h-11 w-full rounded-xl bg-[color:var(--success)] text-sm font-bold text-[color:var(--success-foreground)] flex items-center justify-center gap-2">
                {isStatusLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Ek Siparişi Onayla
              </button>
            </section>
          ) : null}

          <section>
            <h3 className="mb-3 text-sm font-bold uppercase tracking-wider text-muted-foreground">Ürünler</h3>
            <ItemList items={order.items} orderId={order.id} onItem={onItem} />
          </section>

          {onNote ? (
            <section className="rounded-xl border border-border bg-background p-2.5">
              <label className="grid gap-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Sipariş Notu</span>
                <textarea value={note} onChange={(event) => { setNoteSaveState("idle"); setNote(event.target.value.slice(0, 500)); }} rows={1} placeholder="İnce hamur, extra peynir..." className="w-full resize-none rounded-lg border border-border bg-card px-2.5 py-1.5 text-sm outline-none focus:border-primary" />
              </label>
              <button onClick={async () => { const result = await onNote(note); if (result === false) return; setNoteSaveState("saved"); window.setTimeout(() => setNoteSaveState("idle"), 1800); }} className={cn("mt-1.5 inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-bold transition", noteSaveState === "saved" ? "bg-[color:var(--success)] text-[color:var(--success-foreground)]" : "bg-secondary text-foreground hover:bg-secondary/80 active:scale-95")}>
                {noteSaveState === "saved" ? <Check className="h-3.5 w-3.5" /> : null}
                {noteSaveState === "saved" ? "Kaydedildi" : "Notu Kaydet"}
              </button>
            </section>
          ) : null}

          {pendingAdditionalOrders.map((additional) => (
            <section key={additional.id} className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4">
              <h3 className="mb-3 text-sm font-bold uppercase tracking-wider text-emerald-700">Onay Bekleyen Ek Sipariş</h3>
              <ItemList items={additional.items} readonly delta />
              <div className="mt-3 grid grid-cols-2 gap-2">
                {onAdditionalCancel ? <button onClick={() => onAdditionalCancel(additional.id)} className="h-10 rounded-xl bg-secondary text-sm font-bold">İptal Et</button> : null}
                {onAdditionalStatus ? <button onClick={() => onAdditionalStatus(additional.id, "approved")} className="h-10 rounded-xl bg-emerald-600 text-sm font-bold text-white">Ek Siparişi Onayla</button> : null}
              </div>
            </section>
          ))}

          {processedAdditionalOrders.length ? (
            <section className="rounded-2xl border border-emerald-500/20 bg-emerald-500/5 p-4">
              <h3 className="mb-3 text-sm font-bold uppercase tracking-wider text-emerald-700">Ek Siparişler</h3>
              <div className="space-y-2">
                {processedAdditionalOrders.map((additional) => (
                  <div key={additional.id} className="rounded-xl border border-border bg-card p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-emerald-700">Ek Sipariş</span>
                      <span className="text-xs text-muted-foreground">{displayTime(additional.created_at)}</span>
                      {onAdditionalStatus ? <select value={additional.status} onChange={(event) => onAdditionalStatus(additional.id, event.target.value as OrderStatus)} className={cn("ml-auto rounded-full border-0 px-2.5 py-1 text-[10px] font-bold uppercase", statusMeta[additional.status].chip)}>{editableOrderStatuses.map((status) => <option key={status} value={status}>{statusMeta[status].label}</option>)}</select> : null}
                    </div>
                    <p className="mt-2 text-sm font-semibold">{additional.items.map((item) => `${item.qty}x ${baseName(item.name)}`).join(", ")}</p>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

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
            {order.status === "new" ? <ActionButton icon={<Check className="h-4 w-4" />} label="Onayla → Hazırlanıyor" onClick={() => onStatus("approved")} className="bg-primary text-primary-foreground" loading={isStatusLoading} /> : null}
            {order.status === "approved" ? <ActionButton icon={<Check className="h-4 w-4" />} label="Servise Gönder → Servis Edildi" onClick={() => onStatus("served")} className="bg-amber-500 text-white" loading={isStatusLoading} /> : null}
            {order.status === "ready" ? <ActionButton icon={<Check className="h-4 w-4" />} label="Servise Gönder → Servis Edildi" onClick={() => onStatus("served")} className="bg-amber-500 text-white" loading={isStatusLoading} /> : null}
            {onAddService ? <ActionButton icon={<Plus className="h-4 w-4" />} label="Servis Ekle" onClick={onAddService} className="bg-secondary text-foreground" /> : null}
            {onMove ? <ActionButton icon={<ArrowRightLeft className="h-4 w-4" />} label="Taşı" onClick={onMove} className="bg-secondary text-foreground" /> : null}
            <ActionButton icon={<Wallet className="h-4 w-4" />} label="Nakit" onClick={() => onPayment("cash")} className="bg-[color:var(--success)] text-[color:var(--success-foreground)]" disabled={remaining <= 0 || hasPendingAdditional} />
            <ActionButton icon={<CreditCard className="h-4 w-4" />} label="Kart" onClick={() => onPayment("card")} className="bg-primary text-primary-foreground" disabled={remaining <= 0 || hasPendingAdditional} />
            {order.payments.length > 0 && onUndoPayment ? <ActionButton icon={<Minus className="h-4 w-4" />} label="Son Ödemeyi Geri Al" onClick={onUndoPayment} className="bg-amber-500/15 text-amber-700" loading={isUndoLoading} /> : null}
            <ActionButton icon={<Lock className="h-4 w-4" />} label="Masayı Kapat" onClick={() => { if (remaining > 0) setCloseOrderConfirmOpen(true); else { onClose(); onStatus("completed"); } }} className="bg-secondary text-foreground" disabled={hasPendingAdditional} />
            <ActionButton icon={<Trash2 className="h-4 w-4" />} label="Siparişi Sil" onClick={() => setDeleteOrderConfirmOpen(true)} className="bg-destructive/10 text-destructive" />
            <ActionButton icon={<X className="h-4 w-4" />} label="Geri Dön" onClick={onClose} className="bg-secondary text-foreground" />
          </div>
        </div>
      </article>
      {closeOrderConfirmOpen ? (
        <ConfirmModal
          title="Masa kapanıyor"
          message="Bu sipariş için henüz ödeme alınmadı. Masayı şimdi kapatmak siparişi iptal edilmiş kabul eder. Devam edilsin mi?"
          confirmLabel="İptal edilmiş kabul et"
          onCancel={() => setCloseOrderConfirmOpen(false)}
          onConfirm={() => { setCloseOrderConfirmOpen(false); onClose(); onStatus("cancelled"); }}
        />
      ) : null}
      {deleteOrderConfirmOpen ? (
        <ConfirmModal
          title="Siparişi sil"
          message="Bu sipariş masadan kaldırılacak. Devam etmek istiyor musunuz?"
          confirmLabel="Siparişi Sil"
          onCancel={() => setDeleteOrderConfirmOpen(false)}
          onConfirm={() => { setDeleteOrderConfirmOpen(false); onDelete(); }}
        />
      ) : null}
    </div>
  );
}

function ItemList({
  items,
  orderId,
  readonly,
  delta,
  onItem
}: {
  items: OrderItem[];
  orderId?: string;
  readonly?: boolean;
  delta?: boolean;
  onItem?: (orderId: string, itemId: string, action: string, flag?: ItemFlag | null) => void;
}) {
  return (
    <ul className="divide-y divide-border rounded-2xl border border-border bg-background">
      {items.map((item) => (
        <li key={item.id} className={cn("p-3", item.flag && "opacity-70")}>
          <div className="flex items-start gap-3">
            <span className={cn("flex h-8 min-w-8 items-center justify-center rounded-full text-sm font-bold", item.qty < 0 ? "bg-destructive/10 text-destructive" : delta ? "bg-[color:var(--success)]/15 text-[color:var(--success)]" : "bg-secondary")}>{delta && item.qty > 0 ? `+${item.qty}` : item.qty}</span>
            <div className="min-w-0 flex-1">
              <p className={cn("font-semibold leading-snug", item.flag && "line-through")}>{baseName(item.name)}</p>
              {variants(item.name).length ? <p className="text-xs text-muted-foreground">{variants(item.name).join(", ")}</p> : null}
              {item.flag ? <span className="mt-1 inline-flex rounded-full bg-muted px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{item.flag}</span> : null}
            </div>
            <span className={cn("shrink-0 font-black", item.qty < 0 ? "text-destructive" : "text-primary")}>{currency(item.price * item.qty)}</span>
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

function ActionButton({ icon, label, onClick, className, disabled, loading }: { icon: React.ReactNode; label: string; onClick: () => void; className: string; disabled?: boolean; loading?: boolean }) {
  return (
    <button onClick={onClick} disabled={disabled || loading} className={cn("flex min-h-12 items-center justify-center gap-2 rounded-xl px-3 text-sm font-bold transition active:scale-[0.98] disabled:opacity-40", className)}>
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : icon}
      {label}
    </button>
  );
}

function SmallButton({ icon, label, onClick, danger, loading }: { icon?: React.ReactNode; label: string; onClick: () => void; danger?: boolean; loading?: boolean }) {
  return (
    <button onClick={onClick} disabled={loading} className={cn("inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[11px] font-bold disabled:opacity-45", danger ? "bg-destructive/10 text-destructive" : "bg-secondary text-foreground")}>
      {loading ? <Loader2 className="h-3 w-3 animate-spin" /> : icon}
      {label}
    </button>
  );
}

function ConfirmModal({
  title,
  message,
  confirmLabel,
  onCancel,
  onConfirm
}: {
  title: string;
  message: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="fixed inset-0 z-[70] flex items-end bg-black/50 sm:items-center sm:justify-center">
      <button className="absolute inset-0 cursor-default" onClick={onCancel} aria-label="Geri dön" />
      <article className="relative w-full rounded-t-3xl bg-card p-5 shadow-2xl sm:max-w-md sm:rounded-3xl">
        <header className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Onay</p>
            <h2 className="mt-1 font-display text-3xl font-bold text-primary">{title}</h2>
          </div>
          <button onClick={onCancel} className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary" aria-label="Geri dön">
            <X className="h-5 w-5" />
          </button>
        </header>
        <p className="mt-4 text-sm leading-relaxed text-muted-foreground">{message}</p>
        <div className="mt-5 grid grid-cols-2 gap-2">
          <button onClick={onCancel} className="h-12 rounded-xl bg-secondary text-sm font-bold text-foreground">
            Geri Dön
          </button>
          <button onClick={onConfirm} className="h-12 rounded-xl bg-destructive text-sm font-bold text-destructive-foreground">
            {confirmLabel}
          </button>
        </div>
      </article>
    </div>
  );
}

function RegisterView({ role, restaurantSlug, standaloneExpenses = false }: { role: StaffRole; restaurantSlug: string; standaloneExpenses?: boolean }) {
  const queryClient = useQueryClient();
  const [dayOffset, setDayOffset] = useState(0);
  const [reportTab, setReportTab] = useState<"summary" | "expenses" | "orders" | "payments" | "products" | "staff">(standaloneExpenses ? "expenses" : "summary");
  const [expenseRange, setExpenseRange] = useState<"today" | "week" | "month" | "all">("month");
  const [expenseForm, setExpenseForm] = useState({ category: "Genel", description: "", amount: "", payment_type: "cash" as ExpensePaymentType });
  const [newExpenseCategory, setNewExpenseCategory] = useState("");
  const [expenseScanOpen, setExpenseScanOpen] = useState(false);
  const [expenseBreakdown, setExpenseBreakdown] = useState<"none" | "category" | "day">("none");
  const [deletedExpense, setDeletedExpense] = useState<Expense | null>(null);
  const [closeConfirmOpen, setCloseConfirmOpen] = useState(false);
  const [reopenConfirmOpen, setReopenConfirmOpen] = useState(false);
  const [exportLoading, setExportLoading] = useState(false);
  const [exportType, setExportType] = useState<"csv" | "json" | null>(null);
  const range = useMemo(() => todayRangeIstanbul(dayOffset), [dayOffset]);
  const registerQuery = useQuery({
    queryKey: ["register", restaurantSlug, range.date],
    queryFn: async () => {
      const [ordersResponse, closureResponse, expensesResponse, logsResponse, categoriesResponse] = await Promise.all([
        fetch(`/api/orders?startIso=${encodeURIComponent(range.startIso)}&endIso=${encodeURIComponent(range.endIso)}&restaurant=${encodeURIComponent(restaurantSlug)}`),
        fetch(`/api/day-closures?date=${encodeURIComponent(range.date)}&restaurant=${encodeURIComponent(restaurantSlug)}`),
        fetch(`/api/expenses?date=${encodeURIComponent(range.date)}&restaurant=${encodeURIComponent(restaurantSlug)}`),
        fetch(`/api/logs?restaurant=${encodeURIComponent(restaurantSlug)}`),
        fetch(`/api/expense-categories?restaurant=${encodeURIComponent(restaurantSlug)}`)
      ]);
      if (![ordersResponse, closureResponse, expensesResponse, logsResponse, categoriesResponse].every((response) => response.ok)) throw new Error("Adisyon verileri alınamadı.");
      const [ordersJson, closureJson, expensesJson, logsJson, categoriesJson] = await Promise.all([
        ordersResponse.json() as Promise<{ orders: Order[] }>,
        closureResponse.json() as Promise<{ closure: { closed_at: string } | null }>,
        expensesResponse.json() as Promise<{ expenses: Expense[] }>,
        logsResponse.json() as Promise<{ logs: OperationLog[] }>,
        categoriesResponse.json() as Promise<{ categories: ExpenseCategory[] }>
      ]);
      return { orders: ordersJson.orders, closure: closureJson.closure, expenses: expensesJson.expenses, logs: logsJson.logs, expenseCategories: categoriesJson.categories };
    }
  });
  const expensePeriod = useMemo(() => expenseRangeBounds(expenseRange), [expenseRange]);
  const expenseQuery = useQuery({
    queryKey: ["expenses-report", restaurantSlug, expenseRange],
    queryFn: async () => {
      const params = new URLSearchParams({ restaurant: restaurantSlug });
      if (expensePeriod.startIso) params.set("startIso", expensePeriod.startIso);
      if (expensePeriod.endIso) params.set("endIso", expensePeriod.endIso);
      const response = await fetch(`/api/expenses?${params.toString()}`, { cache: "no-store" });
      if (!response.ok) throw new Error("Harcama verileri alınamadı.");
      return (await response.json()) as { expenses: Expense[] };
    }
  });
  const orders = registerQuery.data?.orders ?? [];
  const expenses = registerQuery.data?.expenses ?? [];
  const filteredExpenses = expenseQuery.data?.expenses ?? [];
  const logs = registerQuery.data?.logs ?? [];
  const expenseCategories = registerQuery.data?.expenseCategories ?? [];
  const closure = registerQuery.data?.closure ?? null;
  const loading = registerQuery.isPending;
  const refreshing = registerQuery.isFetching && Boolean(registerQuery.data);
  useEffect(() => {
    if (!deletedExpense) return;
    const timeout = window.setTimeout(() => setDeletedExpense(null), 8000);
    return () => window.clearTimeout(timeout);
  }, [deletedExpense]);
  const expenseCategoryTotals = Array.from(filteredExpenses.reduce((map, expense) => map.set(expense.category, (map.get(expense.category) ?? 0) + Number(expense.amount)), new Map<string, number>()).entries()).sort((left, right) => right[1] - left[1]);
  const expenseDateTotals = Array.from(filteredExpenses.reduce((map, expense) => map.set(expense.day_date, (map.get(expense.day_date) ?? 0) + Number(expense.amount)), new Map<string, number>()).entries()).sort((left, right) => left[0].localeCompare(right[0]));
  const expenseFilterTotal = filteredExpenses.reduce((sum, expense) => sum + Number(expense.amount), 0);

  const closedOrders = orders.filter((order) => order.status === "completed" || order.status === "paid");
  const revenue = closedOrders.reduce((sum, order) => sum + Number(order.total), 0);
  const cash = orders.flatMap((order) => order.payments).filter((payment) => payment.type === "cash").reduce((sum, payment) => sum + payment.amount, 0);
  const card = orders.flatMap((order) => order.payments).filter((payment) => payment.type === "card").reduce((sum, payment) => sum + payment.amount, 0);
  const expenseTotal = expenses.reduce((sum, expense) => sum + Number(expense.amount), 0);
  const cashExpenses = expenses.filter((expense) => expense.payment_type === "cash").reduce((sum, expense) => sum + Number(expense.amount), 0);
  const netCash = cash - cashExpenses;
  const cancelled = orders.filter((order) => order.status === "cancelled").length;
  const openTables = new Set(orders.filter((order) => ["new", "approved", "ready", "served", "paid"].includes(order.status)).map((order) => order.table_no)).size;
  const waitingOrders = orders.filter((order) => order.status === "new").length;
  const emptyTables = Math.max(0, Number(settingsTableCount()) - openTables);
  const paymentRows = orders.flatMap((order, orderIndex) => order.payments.map((payment) => ({ order, payment, orderNo: `A${orderIndex + 1}` })));
  const staffTotals = Array.from(paymentRows.reduce((map, row) => {
    const name = row.payment.staff_name?.trim() || "Belirtilmemiş";
    const current = map.get(name) ?? { name, amount: 0, count: 0 };
    current.amount += Number(row.payment.amount);
    current.count += 1;
    map.set(name, current);
    return map;
  }, new Map<string, { name: string; amount: number; count: number }>()).values()).sort((left, right) => right.amount - left.amount);
  const staffActionTotals = Array.from(logs.filter((log) => {
    const at = new Date(log.created_at).getTime();
    return at >= new Date(range.startIso).getTime() && at < new Date(range.endIso).getTime();
  }).reduce((map, log) => {
    const name = log.staff_name?.trim() || "Belirtilmemiş";
    const current = map.get(name) ?? { name, count: 0, amount: 0, ordersCreated: 0, ordersConfirmed: 0, tablesClosed: 0 };
    current.count += 1;
    current.amount += Number(log.amount ?? 0);
    if (["Yeni Sipariş", "Siparişe Ek", "Ek Sipariş Bekliyor"].includes(log.action_type)) current.ordersCreated += 1;
    if (["Sipariş Onaylandı", "Siparişe Ek Onaylandı"].includes(log.action_type)) current.ordersConfirmed += 1;
    if (log.action_type === "Masa Kapatıldı") current.tablesClosed += 1;
    map.set(name, current);
    return map;
  }, new Map<string, { name: string; count: number; amount: number; ordersCreated: number; ordersConfirmed: number; tablesClosed: number }>()).values()).sort((left, right) => right.count - left.count);
  const productRows = Array.from(orders.flatMap((order) => order.items).reduce((map, item) => {
    const key = baseName(item.name);
    const current = map.get(key) ?? { name: key, qty: 0, total: 0 };
    current.qty += item.qty;
    current.total += item.qty * item.price;
    map.set(key, current);
    return map;
  }, new Map<string, { name: string; qty: number; total: number }>()).values()).sort((left, right) => right.total - left.total);

  function settingsTableCount() {
    return Math.max(orders.length ? openTables : 0, 20);
  }

  const saveExpense = async () => {
    const amount = Number(expenseForm.amount.replace(",", "."));
    if (!Number.isFinite(amount) || amount <= 0) return;
    const previous = registerQuery.data;
    const previousExpenseReport = expenseQuery.data;
    const optimistic: Expense = {
      id: `optimistic:${Date.now()}`,
      day_date: range.date,
      category: expenseForm.category.trim() || "Genel",
      description: expenseForm.description.trim(),
      amount,
      payment_type: expenseForm.payment_type,
      staff_name: "Siz",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
    queryClient.setQueryData(["register", restaurantSlug, range.date], (current: typeof previous) => current ? { ...current, expenses: [optimistic, ...current.expenses] } : current);
    queryClient.setQueryData<{ expenses: Expense[] }>(["expenses-report", restaurantSlug, expenseRange], (current) => current ? { ...current, expenses: [optimistic, ...current.expenses] } : current);
    setExpenseForm({ category: expenseCategories[0]?.name ?? "Genel", description: "", amount: "", payment_type: "cash" });
    void (async () => {
      try {
        const response = await fetch("/api/expenses", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ date: range.date, category: optimistic.category, description: optimistic.description, amount, payment_type: optimistic.payment_type, restaurantSlug })
        });
        if (!response.ok) throw new Error("Harcama eklenemedi.");
        void queryClient.invalidateQueries({ queryKey: ["register", restaurantSlug, range.date], refetchType: "none" });
        void queryClient.invalidateQueries({ queryKey: ["expenses-report", restaurantSlug, expenseRange], refetchType: "none" });
      } catch (error) {
        queryClient.setQueryData(["register", restaurantSlug, range.date], previous);
        queryClient.setQueryData(["expenses-report", restaurantSlug, expenseRange], previousExpenseReport);
        toast.error(error instanceof Error ? error.message : "Harcama eklenemedi.");
      }
    })();
  };

  const addOptimisticExpenses = (newExpenses: Expense[]) => {
    queryClient.setQueryData(["register", restaurantSlug, range.date], (current: typeof registerQuery.data) => current ? {
      ...current,
      expenses: [...newExpenses.filter((expense) => expense.day_date === range.date), ...current.expenses]
    } : current);
    queryClient.setQueryData<{ expenses: Expense[] }>(["expenses-report", restaurantSlug, expenseRange], (current) => current ? { ...current, expenses: [...newExpenses, ...current.expenses] } : current);
  };

  const replaceOptimisticExpenses = (optimisticIds: string[], savedExpenses: Expense[]) => {
    const idSet = new Set(optimisticIds);
    queryClient.setQueryData(["register", restaurantSlug, range.date], (current: typeof registerQuery.data) => current ? {
      ...current,
      expenses: [...savedExpenses.filter((expense) => expense.day_date === range.date), ...current.expenses.filter((expense) => !idSet.has(expense.id))]
    } : current);
    queryClient.setQueryData<{ expenses: Expense[] }>(["expenses-report", restaurantSlug, expenseRange], (current) => current ? { ...current, expenses: [...savedExpenses, ...current.expenses.filter((expense) => !idSet.has(expense.id))] } : current);
    void queryClient.invalidateQueries({ queryKey: ["register", restaurantSlug, range.date], refetchType: "none" });
    void queryClient.invalidateQueries({ queryKey: ["expenses-report", restaurantSlug, expenseRange], refetchType: "none" });
  };

  const rollbackOptimisticExpenses = (optimisticIds: string[]) => {
    const idSet = new Set(optimisticIds);
    queryClient.setQueryData(["register", restaurantSlug, range.date], (current: typeof registerQuery.data) => current ? { ...current, expenses: current.expenses.filter((expense) => !idSet.has(expense.id)) } : current);
    queryClient.setQueryData<{ expenses: Expense[] }>(["expenses-report", restaurantSlug, expenseRange], (current) => current ? { ...current, expenses: current.expenses.filter((expense) => !idSet.has(expense.id)) } : current);
  };

  const addExpenseCategory = () => {
    const name = newExpenseCategory.trim();
    if (!name) return;
    const optimistic: ExpenseCategory = { id: `optimistic:${Date.now()}`, name, created_at: new Date().toISOString() };
    queryClient.setQueryData(["register", restaurantSlug, range.date], (current: typeof registerQuery.data) => current ? { ...current, expenseCategories: [...current.expenseCategories, optimistic] } : current);
    setExpenseForm((value) => ({ ...value, category: name }));
    setNewExpenseCategory("");
    void (async () => {
      try {
        const response = await fetch("/api/expense-categories", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, restaurantSlug }) });
        const payload = (await response.json().catch(() => ({}))) as { category?: ExpenseCategory; error?: string };
        if (!response.ok || !payload.category) throw new Error(payload.error ?? "Harcama kategorisi oluşturulamadı.");
        queryClient.setQueryData(["register", restaurantSlug, range.date], (current: typeof registerQuery.data) => current ? { ...current, expenseCategories: current.expenseCategories.map((category) => category.id === optimistic.id ? payload.category! : category) } : current);
      } catch (error) {
        queryClient.setQueryData(["register", restaurantSlug, range.date], (current: typeof registerQuery.data) => current ? { ...current, expenseCategories: current.expenseCategories.filter((category) => category.id !== optimistic.id) } : current);
        toast.error(error instanceof Error ? error.message : "Harcama kategorisi oluşturulamadı.");
      }
    })();
  };

  const removeExpense = async (expenseId: string) => {
    const previous = registerQuery.data;
    const previousExpenseReport = expenseQuery.data;
    const target = previous?.expenses.find((expense) => expense.id === expenseId) ?? expenseQuery.data?.expenses.find((expense) => expense.id === expenseId);
    if (target) setDeletedExpense(target);
    queryClient.setQueryData(["register", restaurantSlug, range.date], (current: typeof previous) => current ? { ...current, expenses: current.expenses.filter((expense) => expense.id !== expenseId) } : current);
    queryClient.setQueryData<{ expenses: Expense[] }>(["expenses-report", restaurantSlug, expenseRange], (current) => current ? { ...current, expenses: current.expenses.filter((expense) => expense.id !== expenseId) } : current);
    void (async () => {
      try {
        const response = await fetch(`/api/expenses?id=${encodeURIComponent(expenseId)}&restaurant=${encodeURIComponent(restaurantSlug)}`, { method: "DELETE" });
        if (!response.ok) throw new Error("Harcama silinemedi.");
        void queryClient.invalidateQueries({ queryKey: ["register", restaurantSlug, range.date], refetchType: "none" });
        void queryClient.invalidateQueries({ queryKey: ["expenses-report", restaurantSlug, expenseRange], refetchType: "none" });
      } catch (error) {
        queryClient.setQueryData(["register", restaurantSlug, range.date], previous);
        queryClient.setQueryData(["expenses-report", restaurantSlug, expenseRange], previousExpenseReport);
        setDeletedExpense(null);
        toast.error(error instanceof Error ? error.message : "Harcama silinemedi.");
      }
    })();
  };

  const undoExpense = async () => {
    const target = deletedExpense;
    if (!target) return;
    const optimisticId = `optimistic:expense-restore:${Date.now()}`;
    const optimisticTarget = { ...target, id: optimisticId, updated_at: new Date().toISOString() };
    setDeletedExpense(null);
    queryClient.setQueryData(["register", restaurantSlug, range.date], (current: typeof registerQuery.data) => current && target.day_date === range.date ? { ...current, expenses: [optimisticTarget, ...current.expenses.filter((expense) => expense.id !== target.id)] } : current);
    queryClient.setQueryData<{ expenses: Expense[] }>(["expenses-report", restaurantSlug, expenseRange], (current) => current ? { ...current, expenses: [optimisticTarget, ...current.expenses.filter((expense) => expense.id !== target.id)] } : current);
    try {
      const response = await fetch("/api/expenses", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date: target.day_date, category: target.category, description: target.description, amount: target.amount, payment_type: target.payment_type, restaurantSlug }) });
      const payload = (await response.json().catch(() => ({}))) as { expense?: Expense; error?: string };
      if (!response.ok || !payload.expense) throw new Error(payload.error ?? "Harcama geri alınamadı.");
      const restored = payload.expense;
      queryClient.setQueryData(["register", restaurantSlug, range.date], (current: typeof registerQuery.data) => current ? { ...current, expenses: current.expenses.map((expense) => expense.id === optimisticId ? restored : expense) } : current);
      queryClient.setQueryData<{ expenses: Expense[] }>(["expenses-report", restaurantSlug, expenseRange], (current) => current ? { ...current, expenses: current.expenses.map((expense) => expense.id === optimisticId ? restored : expense) } : current);
      void queryClient.invalidateQueries({ queryKey: ["register", restaurantSlug, range.date], refetchType: "none" });
      void queryClient.invalidateQueries({ queryKey: ["expenses-report", restaurantSlug, expenseRange], refetchType: "none" });
    } catch (error) {
      queryClient.setQueryData(["register", restaurantSlug, range.date], (current: typeof registerQuery.data) => current ? { ...current, expenses: current.expenses.filter((expense) => expense.id !== optimisticId) } : current);
      queryClient.setQueryData<{ expenses: Expense[] }>(["expenses-report", restaurantSlug, expenseRange], (current) => current ? { ...current, expenses: current.expenses.filter((expense) => expense.id !== optimisticId) } : current);
      toast.error(error instanceof Error ? error.message : "Harcama geri alınamadı.");
    }
  };

  const confirmCloseRegister = async () => {
    const previous = registerQuery.data;
    const closedAt = new Date().toISOString();
    queryClient.setQueryData(["register", restaurantSlug, range.date], (current: typeof previous) => current ? { ...current, closure: { closed_at: closedAt } } : current);
    setCloseConfirmOpen(false);
    void (async () => {
      try {
        const response = await fetch("/api/day-closures", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ date: range.date, restaurantSlug })
        });
        if (!response.ok) throw new Error("Kasa kapatılamadı.");
        void queryClient.invalidateQueries({ queryKey: ["register", restaurantSlug, range.date], refetchType: "none" });
      } catch (error) {
        queryClient.setQueryData(["register", restaurantSlug, range.date], previous);
        toast.error(error instanceof Error ? error.message : "Kasa kapatılamadı.");
      }
    })();
  };

  const confirmReopenRegister = async () => {
    const previous = registerQuery.data;
    queryClient.setQueryData(["register", restaurantSlug, range.date], (current: typeof previous) => current ? { ...current, closure: null } : current);
    setReopenConfirmOpen(false);
    void (async () => {
      try {
        const response = await fetch(`/api/day-closures?date=${encodeURIComponent(range.date)}&restaurant=${encodeURIComponent(restaurantSlug)}`, { method: "DELETE" });
        if (!response.ok) throw new Error("Kasa yeniden açılamadı.");
        void queryClient.invalidateQueries({ queryKey: ["register", restaurantSlug, range.date], refetchType: "none" });
      } catch (error) {
        queryClient.setQueryData(["register", restaurantSlug, range.date], previous);
        toast.error(error instanceof Error ? error.message : "Kasa yeniden açılamadı.");
      }
    })();
  };

  const exportCSV = () => {
    setExportLoading(true);
    setExportType("csv");
    try {
      const statusLabels: Record<string, string> = {
        new: "Yeni",
        approved: "Hazırlanıyor",
        ready: "Mutfakta Hazır",
        served: "Servis Edildi",
        paid: "Ödeme Alındı",
        completed: "Ödeme Alındı",
        cancelled: "İptal Edildi"
      };

      const escapeCSV = (value: string | number) => {
        const str = String(value);
        if (str.includes(",") || str.includes('"') || str.includes("\n")) {
          return `"${str.replace(/"/g, '""')}"`;
        }
        return str;
      };

      const headers = [
        "Sipariş ID",
        "Masa",
        "Tarih",
        "Saat",
        "Durum",
        "Ürün",
        "Miktar",
        "Birim Fiyat",
        "Satır Toplam",
        "Bayrak",
        "Sipariş Toplam",
        "Ödeme Yöntemi",
        "Ödenen"
      ];

      const rows: string[][] = [];
      for (const order of orders) {
        const date = new Date(order.created_at);
        const dateStr = date.toLocaleDateString("tr-TR");
        const timeStr = date.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
        const totalPaid = order.payments.reduce((sum, p) => sum + p.amount, 0);
        const paymentMethods = [...new Set(order.payments.map((p) => (p.type === "cash" ? "Nakit" : "Kart")))].join("+");

        if (order.items.length === 0) {
          rows.push([
            order.id,
            order.table_no,
            dateStr,
            timeStr,
            statusLabels[order.status] ?? order.status,
            "-",
            "0",
            "0",
            "0",
            "-",
            String(order.total),
            paymentMethods || "-",
            String(totalPaid)
          ]);
        } else {
          for (let i = 0; i < order.items.length; i++) {
            const item = order.items[i];
            rows.push([
              i === 0 ? order.id : "",
              i === 0 ? order.table_no : "",
              i === 0 ? dateStr : "",
              i === 0 ? timeStr : "",
              i === 0 ? (statusLabels[order.status] ?? order.status) : "",
              baseName(item.name),
              String(item.qty),
              String(item.price),
              String(item.price * item.qty),
              item.flag ?? "-",
              i === 0 ? String(order.total) : "",
              i === 0 ? (paymentMethods || "-") : "",
              i === 0 ? String(totalPaid) : ""
            ]);
          }
        }
      }

      const csvContent = [
        `# Adisyon Raporu - ${range.label}`,
        `# Oluşturulma: ${new Date().toLocaleString("tr-TR")}`,
        `# Toplam Sipariş: ${orders.length} | Günlük Ciro: ${currency(revenue)} | Nakit: ${currency(cash)} | Kart: ${currency(card)}`,
        "",
        headers.map(escapeCSV).join(","),
        ...rows.map((row) => row.map(escapeCSV).join(","))
      ].join("\n");

      const bom = "\uFEFF"; // UTF-8 BOM for Excel compatibility
      const blob = new Blob([bom + csvContent], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `adisyon-${range.date}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } finally {
      setExportLoading(false);
      setExportType(null);
    }
  };

  const exportJSON = () => {
    setExportLoading(true);
    setExportType("json");
    try {
      const report = {
        meta: {
          date: range.date,
          label: range.label,
          generatedAt: new Date().toISOString(),
          closedAt: closure?.closed_at ?? null
        },
        summary: {
          totalOrders: orders.length,
          completedOrders: closedOrders.length,
          cancelledOrders: cancelled,
          totalRevenue: revenue,
          cashRevenue: cash,
          cardRevenue: card,
          totalExpenses: expenseTotal,
          cashExpenses,
          netCash,
          averageOrderValue: closedOrders.length ? Number((revenue / closedOrders.length).toFixed(2)) : 0
        },
        expenses,
        orders: orders.map((order) => ({
          id: order.id,
          table: order.table_no,
          status: order.status,
          total: order.total,
          createdAt: order.created_at,
          updatedAt: order.updated_at,
          payments: order.payments,
          items: order.items.map((item) => ({
            name: baseName(item.name),
            fullName: item.name,
            qty: item.qty,
            price: item.price,
            subtotal: item.price * item.qty,
            flag: item.flag ?? null,
            category: item.category
          }))
        }))
      };

      const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `adisyon-${range.date}.json`;
      link.click();
      URL.revokeObjectURL(url);
    } finally {
      setExportLoading(false);
      setExportType(null);
    }
  };

  return (
    <main className="relative mx-auto max-w-6xl space-y-5 px-4 py-5">
      <RefreshIndicator visible={loading || refreshing || (expenseQuery.isFetching && Boolean(expenseQuery.data))} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button onClick={() => setDayOffset((value) => value - 1)} className="flex h-9 w-9 items-center justify-center rounded-full bg-secondary">‹</button>
          <div className="px-2">
            <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">{standaloneExpenses ? "Harcamalar" : "Adisyon"}</p>
            <p className="font-bold tabular-nums">{range.label}</p>
            {closure ? <p className="text-[10px] font-semibold text-destructive">Kasa kapalı · Yeni sipariş alınmaz · {displayTime(closure.closed_at)}</p> : null}
          </div>
          <button onClick={() => setDayOffset((value) => Math.min(0, value + 1))} disabled={dayOffset === 0} className="flex h-9 w-9 items-center justify-center rounded-full bg-secondary disabled:opacity-40">›</button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {orders.length > 0 ? (
            <div className="flex items-center gap-1.5">
              <button
                onClick={exportCSV}
                disabled={exportLoading}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-secondary px-3.5 text-xs font-bold text-foreground transition hover:bg-secondary/80 disabled:opacity-40"
              >
                {exportLoading && exportType === "csv" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                Excel
              </button>
              <button
                onClick={exportJSON}
                disabled={exportLoading}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-secondary px-3.5 text-xs font-bold text-foreground transition hover:bg-secondary/80 disabled:opacity-40"
              >
                {exportLoading && exportType === "json" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                JSON
              </button>
            </div>
          ) : null}
          {role === "admin" || role === "kasiyer" ? (
            <button onClick={() => (closure ? setReopenConfirmOpen(true) : setCloseConfirmOpen(true))} className={cn("rounded-full px-5 py-2.5 text-sm font-bold", closure ? "bg-secondary text-foreground" : "bg-destructive text-destructive-foreground")}>
              {closure ? "Kasayı Geri Aç" : "Kasayı Kapat"}
            </button>
          ) : null}
        </div>
      </div>

      <div className={cn("no-scrollbar flex gap-2 overflow-x-auto border-b border-border", standaloneExpenses && "hidden")}>
        {[
          ["summary", "Özet"],
          ["expenses", "Harcamalar"],
          ["orders", "Adisyonlar"],
          ["payments", "Ödemeler"],
          ["products", "Ürün Raporu"],
          ["staff", "Personel Raporu"]
        ].map(([key, label]) => (
          <button
            key={key}
            onClick={() => setReportTab(key as typeof reportTab)}
            className={cn("shrink-0 border-b-2 px-4 py-2 text-sm font-bold", reportTab === key ? "border-primary text-primary" : "border-transparent text-muted-foreground")}
          >
            {label}
          </button>
        ))}
      </div>

      {reportTab === "summary" ? (
        <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Metric label="Günlük Ciro" value={currency(revenue)} />
        <Metric label="Toplam Sipariş" value={String(orders.length)} />
        <Metric label="Nakit" value={currency(cash)} />
        <Metric label="Kart" value={currency(card)} />
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Metric label="Tamamlanan" value={String(closedOrders.length)} />
        <Metric label="İptal" value={String(cancelled)} danger />
        <Metric label="Harcamalar" value={currency(expenseTotal)} danger />
        <Metric label="Net Nakit" value={currency(netCash)} />
      </div>
      <TableStatusSummary openTables={openTables} waitingOrders={waitingOrders} emptyTables={emptyTables} />
      <section className="rounded-3xl border border-border bg-card p-5 shadow-[var(--shadow-soft)]">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-bold uppercase tracking-wider">Personel tahsilatı</h2>
          <span className="text-xs text-muted-foreground">{range.label}</span>
        </div>
        {staffTotals.length ? (
          <ul className="mt-3 divide-y divide-border">
            {staffTotals.map((staff) => (
              <li key={staff.name} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="font-semibold">{staff.name}</span>
                <span className="text-right"><strong className="font-black text-primary">{currency(staff.amount)}</strong> <span className="text-xs text-muted-foreground">{staff.count} hesap</span></span>
              </li>
            ))}
          </ul>
        ) : <p className="mt-3 text-sm text-muted-foreground">Bu dönemde personel tahsilatı yok.</p>}
      </section>
        </>
      ) : null}

      {reportTab === "expenses" ? (
      <section className="overflow-hidden rounded-3xl border border-border bg-card shadow-[var(--shadow-soft)]">
        <header className="flex items-center gap-2 border-b border-border px-5 py-3">
          <Wallet className="h-4 w-4 text-muted-foreground" />
          <h2 className="text-sm font-bold uppercase tracking-wider">Harcamalar</h2>
          <span className="ml-auto text-xs text-muted-foreground">{filteredExpenses.length} kayıt · {currency(expenseFilterTotal)}</span>
        </header>
        <div className="flex flex-wrap items-center gap-2 border-b border-border px-5 py-3">
          <span className="text-xs font-bold text-muted-foreground">Dönem</span>
          {([['today', 'Bugün'], ['week', 'Bu hafta'], ['month', 'Bu ay'], ['all', 'Tümü']] as const).map(([value, label]) => (
            <button key={value} onClick={() => setExpenseRange(value)} className={cn("rounded-full px-3 py-1.5 text-xs font-bold", expenseRange === value ? "bg-primary text-primary-foreground" : "bg-secondary text-foreground")}>{label}</button>
          ))}
          {role === "admin" || role === "kasiyer" ? (
            <button onClick={() => setExpenseScanOpen(true)} className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground"><Upload className="h-3.5 w-3.5" /> Fişten oku</button>
          ) : null}
          <span className="text-xs font-bold text-muted-foreground">Görünüm</span>
          <button onClick={() => setExpenseBreakdown((value) => value === "category" ? "none" : "category")} className={cn("rounded-full px-3 py-1.5 text-xs font-bold", expenseBreakdown === "category" ? "bg-primary text-primary-foreground" : "bg-secondary")}>Kategori</button>
          <button onClick={() => setExpenseBreakdown((value) => value === "day" ? "none" : "day")} className={cn("rounded-full px-3 py-1.5 text-xs font-bold", expenseBreakdown === "day" ? "bg-primary text-primary-foreground" : "bg-secondary")}>Gün</button>
          <button onClick={() => downloadRowsAsCsv(`harcamalar-${expenseRange}.csv`, [
            ["Tarih", "Kategori", "Not", "Tutar", "Ödeme", "Personel"],
            ...filteredExpenses.map((expense) => [expense.day_date, expense.category, expense.description, expense.amount, expense.payment_type, expense.staff_name ?? ""])
          ])} className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1.5 text-xs font-bold"><Download className="h-3.5 w-3.5" /> Excel</button>
        </div>
        {role === "admin" || role === "kasiyer" ? (
          <div className="grid gap-2 border-b border-border p-4 md:grid-cols-[170px_minmax(0,1fr)_120px_140px_auto]">
            <select value={expenseForm.category} onChange={(event) => setExpenseForm((value) => ({ ...value, category: event.target.value }))} className="h-11 rounded-xl border border-border bg-background px-3 text-sm">
              <option value="Genel">Genel</option>
              {expenseCategories.filter((category) => category.name !== "Genel").map((category) => <option key={category.id} value={category.name}>{category.name}</option>)}
            </select>
            <input value={expenseForm.description} onChange={(event) => setExpenseForm((value) => ({ ...value, description: event.target.value }))} placeholder="Harcama notu" className="h-11 rounded-xl border border-border bg-background px-3 text-sm" aria-label="Harcama notu" />
            <input value={expenseForm.amount} onChange={(event) => setExpenseForm((value) => ({ ...value, amount: event.target.value.replace(",", ".") }))} placeholder="Tutar" inputMode="decimal" className="h-11 rounded-xl border border-border bg-background px-3 text-sm" />
            <select value={expenseForm.payment_type} onChange={(event) => setExpenseForm((value) => ({ ...value, payment_type: event.target.value as ExpensePaymentType }))} className="h-11 rounded-xl border border-border bg-background px-3 text-sm">
              <option value="cash">Nakit</option>
              <option value="card">Kart</option>
              <option value="transfer">Havale</option>
              <option value="other">Diğer</option>
            </select>
            <button onClick={saveExpense} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground">
              <Plus className="h-4 w-4" />
              Ekle
            </button>
            <div className="col-span-full flex flex-wrap gap-2 pt-1">
              <input value={newExpenseCategory} onChange={(event) => setNewExpenseCategory(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addExpenseCategory(); } }} placeholder="Yeni harcama kategorisi" className="h-9 min-w-52 flex-1 rounded-lg border border-border bg-background px-3 text-sm" />
              <button onClick={addExpenseCategory} className="h-9 rounded-lg bg-secondary px-3 text-xs font-bold">Kategori Ekle</button>
            </div>
          </div>
        ) : null}
        {filteredExpenses.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">Bu gün için harcama yok.</p>
        ) : (
          <>
          {expenseBreakdown !== "none" ? <div className="border-b border-border p-5">
          {expenseBreakdown === "category" ? <ExpenseBars title="Kategori karşılaştırması" rows={expenseCategoryTotals.map(([label, value]) => ({ label, value }))} /> : null}
          {expenseBreakdown === "day" ? <ExpenseBars title="Günlük toplam" rows={expenseDateTotals.map(([label, value]) => ({ label, value }))} /> : null}
          </div> : null}
          <ul className="divide-y divide-border">
            {filteredExpenses.map((expense) => (
              <li key={expense.id} className="grid gap-3 px-5 py-3 text-sm sm:grid-cols-[1fr_auto_auto] sm:items-center">
                <div className="min-w-0">
                  <p className="font-bold">{expense.description || "Harcama"}</p>
                  <p className="text-xs font-semibold text-primary">{expense.category}</p>
                  <p className="truncate text-xs text-muted-foreground">{displayTime(expense.created_at)}{expense.staff_name ? ` · ${expense.staff_name}` : ""}</p>
                </div>
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  {expense.payment_type === "cash" ? "Nakit" : expense.payment_type === "card" ? "Kart" : expense.payment_type === "transfer" ? "Havale" : "Diğer"}
                </span>
                <div className="flex items-center justify-between gap-3 sm:justify-end">
                  <span className="font-extrabold text-destructive">{currency(expense.amount)}</span>
                  {role === "admin" || role === "kasiyer" ? (
                    <button onClick={() => removeExpense(expense.id)} className="rounded-lg p-2 text-destructive hover:bg-destructive/10" aria-label="Harcamayı sil">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
          </>
        )}
      </section>
      ) : null}

      {reportTab === "orders" ? (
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
                  <p className="truncate text-xs text-muted-foreground">{displayTime(order.created_at)} · {order.items.reduce((sum, item) => sum + item.qty, 0)} ürün{order.note ? ` · Not: ${order.note}` : ""}</p>
                </div>
                <span className={cn("hidden rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider sm:inline-flex", statusMeta[order.status].chip)}>{statusMeta[order.status].label}</span>
                <span className={cn("shrink-0 font-extrabold", order.status === "cancelled" && "text-muted-foreground line-through")}>{currency(order.total)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      ) : null}

      {reportTab === "payments" ? <PaymentsReport rows={paymentRows} /> : null}
      {reportTab === "products" ? <ProductReport rows={productRows} /> : null}
      {reportTab === "staff" ? <StaffReport rows={staffTotals} actions={staffActionTotals} /> : null}

      {closeConfirmOpen ? (
        <ConfirmModal
          title="Kasayı Kapat"
          message={`${range.label} için kasayı kapatmak istiyor musunuz?`}
          confirmLabel="Kasayı Kapat"
          onCancel={() => setCloseConfirmOpen(false)}
          onConfirm={confirmCloseRegister}
        />
      ) : null}
      {reopenConfirmOpen ? (
        <ConfirmModal
          title="Kasayı Geri Aç"
          message={`${range.label} için kasa kapanışı geri alınsın mı?`}
          confirmLabel="Kasayı Geri Aç"
          onCancel={() => setReopenConfirmOpen(false)}
          onConfirm={confirmReopenRegister}
        />
      ) : null}
      {expenseScanOpen ? (
        <ExpenseScanModal
          restaurantSlug={restaurantSlug}
          defaultDate={range.date}
          categories={expenseCategories}
          onClose={() => setExpenseScanOpen(false)}
          onOptimistic={addOptimisticExpenses}
          onCommitted={replaceOptimisticExpenses}
          onRollback={rollbackOptimisticExpenses}
        />
      ) : null}
      {deletedExpense ? (
        <div className="fixed bottom-5 right-5 z-[80] flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-sm font-bold shadow-2xl">
          <span>Harcama silindi.</span>
          <button onClick={() => { void undoExpense(); }} className="rounded-xl bg-primary px-3 py-2 text-primary-foreground">Geri al</button>
        </div>
      ) : null}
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

function TableStatusSummary({ openTables, waitingOrders, emptyTables }: { openTables: number; waitingOrders: number; emptyTables: number }) {
  const total = Math.max(1, openTables + waitingOrders + emptyTables);
  const openDeg = (openTables / total) * 360;
  const waitingDeg = (waitingOrders / total) * 360;
  return (
    <section className="rounded-3xl border border-border bg-card p-5 shadow-[var(--shadow-soft)]">
      <h2 className="text-sm font-bold uppercase tracking-wider">Masa durumu</h2>
      <div className="mt-4 grid gap-5 md:grid-cols-[240px_1fr] md:items-center">
        <div
          className="mx-auto h-52 w-52 rounded-full"
          style={{
            background: `conic-gradient(var(--success) 0deg ${openDeg}deg, #ef4444 ${openDeg}deg ${openDeg + waitingDeg}deg, var(--muted) ${openDeg + waitingDeg}deg 360deg)`
          }}
        />
        <div className="grid grid-cols-3 gap-3 text-center">
          <Metric label="Açık" value={String(openTables)} />
          <Metric label="Sipariş Bekleyen" value={String(waitingOrders)} danger />
          <Metric label="Boş" value={String(emptyTables)} />
        </div>
      </div>
    </section>
  );
}

function PaymentsReport({ rows }: { rows: Array<{ order: Order; payment: { type: PaymentType; amount: number; at: string; staff_name?: string | null }; orderNo: string }> }) {
  return (
    <section className="overflow-hidden rounded-3xl border border-border bg-card shadow-[var(--shadow-soft)]">
      <header className="flex items-center gap-2 border-b border-border px-5 py-3">
        <Wallet className="h-4 w-4 text-muted-foreground" />
        <h2 className="text-sm font-bold uppercase tracking-wider">Ödemeler</h2>
      </header>
      <ul className="divide-y divide-border">
        {rows.length ? rows.map((row, index) => (
          <li key={`${row.order.id}:${index}`} className="grid gap-1 px-5 py-3 text-sm sm:grid-cols-[70px_1fr_130px_1fr_auto] sm:items-center sm:gap-3">
            <span className="font-bold text-primary">{row.orderNo}</span>
            <span>Masa {row.order.table_no}</span>
            <span className="font-bold">{row.payment.type === "cash" ? "Nakit" : "Kredi Kartı"}</span>
            <span className="text-xs text-muted-foreground">{row.payment.staff_name ? `Personel: ${row.payment.staff_name}` : "Personel belirtilmemiş"}</span>
            <span className="text-right font-extrabold">{currency(row.payment.amount)}</span>
          </li>
        )) : <li className="p-6 text-center text-sm text-muted-foreground">Ödeme yok.</li>}
      </ul>
    </section>
  );
}

function ProductReport({ rows }: { rows: Array<{ name: string; qty: number; total: number }> }) {
  return (
    <section className="overflow-hidden rounded-3xl border border-border bg-card shadow-[var(--shadow-soft)]">
      <header className="flex items-center gap-2 border-b border-border px-5 py-3">
        <BarChart3 className="h-4 w-4 text-muted-foreground" />
        <h2 className="text-sm font-bold uppercase tracking-wider">Ürün Raporu</h2>
      </header>
      <ul className="divide-y divide-border">
        {rows.length ? rows.map((row) => (
          <li key={row.name} className="grid grid-cols-[1fr_80px_auto] gap-3 px-5 py-3 text-sm">
            <span className="font-bold">{row.name}</span>
            <span className="text-center">{row.qty}</span>
            <span className="text-right font-extrabold">{currency(row.total)}</span>
          </li>
        )) : <li className="p-6 text-center text-sm text-muted-foreground">Ürün satışı yok.</li>}
      </ul>
    </section>
  );
}

function StaffReport({ rows, actions }: { rows: Array<{ name: string; amount: number; count: number }>; actions: Array<{ name: string; count: number; amount: number; ordersCreated: number; ordersConfirmed: number; tablesClosed: number }> }) {
  return (
    <section className="rounded-3xl border border-border bg-card p-6 shadow-[var(--shadow-soft)]">
      <h2 className="text-sm font-bold uppercase tracking-wider">Personel Raporu</h2>
      {actions.length ? <ul className="mt-4 divide-y divide-border">{actions.map((row) => {
        const payment = rows.find((item) => item.name === row.name);
        return <li key={row.name} className="grid gap-2 py-3 text-sm sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
          <span className="font-semibold">{row.name}</span>
          <span className="flex flex-wrap justify-start gap-x-3 gap-y-1 text-xs text-muted-foreground sm:justify-end">
            <strong className="font-black text-primary">{row.count} işlem</strong>
            <span>{row.ordersCreated} sipariş oluşturdu</span>
            <span>{row.ordersConfirmed} sipariş onayladı</span>
            <span>{row.tablesClosed} masa kapattı</span>
            {payment ? <span>{currency(payment.amount)} tahsilat</span> : null}
          </span>
        </li>;
      })}</ul> : <p className="mt-4 text-sm text-muted-foreground">Bu dönemde personel işlemi yok.</p>}
    </section>
  );
}

function SettingsView({ settings, onSettings, restaurantSlug, initialConfig }: { settings: { total_tables: number }; onSettings: (settings: { total_tables: number }) => void; restaurantSlug: string; initialConfig?: RestaurantConfig }) {
  const availableCategories = initialConfig?.categories ?? categories;
  const currentRestaurant = initialConfig?.restaurant ?? restaurant;
  const [totalTables, setTotalTables] = useState(settings.total_tables);
  const [tableKeys, setTableKeys] = useState<Record<string, string>>({});
  const [restaurantCategories, setRestaurantCategories] = useState(availableCategories);
  const [restaurantForm, setRestaurantForm] = useState<RestaurantForm>(() =>
    restaurantFormFromConfig(initialConfig ?? { restaurant: currentRestaurant, categories: availableCategories })
  );
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [availability, setAvailability] = useState<Record<string, ProductAvailability>>({});
  const [newStaff, setNewStaff] = useState({ name: "", password: "", role: "garson" as StaffRole });
  const [productForm, setProductForm] = useState<ProductForm>(() => emptyProductForm(availableCategories));
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [deleteProductTarget, setDeleteProductTarget] = useState<Product | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [expandedProductCategories, setExpandedProductCategories] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(availableCategories.map((category) => [category.id, category.id !== "İçecekler"]))
  );
  const [settingsTab, setSettingsTab] = useState<"restaurant" | "qr" | "staff" | "products" | "stations" | "security">("restaurant");
  const [passwordForm, setPasswordForm] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });
  const [loadingActions, setLoadingActions] = useState<Record<string, boolean>>({});

  const setActionLoading = (key: string, isLoading: boolean) => {
    setLoadingActions((prev) => ({ ...prev, [key]: isLoading }));
  };

  const settingsQuery = useQuery({
    queryKey: ["settings-view", restaurantSlug],
    queryFn: async () => {
      const selectedParam = `?restaurant=${encodeURIComponent(restaurantSlug)}`;
      const [staffResponse, productsResponse, availabilityResponse, restaurantResponse, tableKeysResponse] = await Promise.all([
        fetch(`/api/staff${selectedParam}`),
        fetch(`/api/products${selectedParam}`),
        fetch(`/api/product-availability${selectedParam}`),
        fetch(`/api/restaurant${selectedParam}`),
        fetch(`/api/table-keys${selectedParam}`)
      ]);
      if (![staffResponse, productsResponse, availabilityResponse, restaurantResponse, tableKeysResponse].every((response) => response.ok)) throw new Error("Ayar verileri alınamadı.");
      const [staffJson, productsJson, availabilityJson, restaurantConfig, tableKeysJson] = await Promise.all([
        staffResponse.json() as Promise<{ staff: StaffMember[] }>,
        productsResponse.json() as Promise<{ products: Product[] }>,
        availabilityResponse.json() as Promise<{ availability: ProductAvailability[] }>,
        restaurantResponse.json() as Promise<RestaurantConfig>,
        tableKeysResponse.json() as Promise<{ keys: Record<string, string> }>
      ]);
      return {
        staff: staffJson.staff,
        products: productsJson.products,
        availability: Object.fromEntries(availabilityJson.availability.map((row) => [row.product_key, row])),
        restaurantConfig,
        tableKeys: tableKeysJson.keys
      };
    }
  });
  const settingsData = settingsQuery.data;
  const load = settingsQuery.refetch;

  useEffect(() => {
    if (!settingsData) return;
    setStaff(settingsData.staff);
    setProducts(settingsData.products);
    setAvailability(settingsData.availability);
    setRestaurantForm(restaurantFormFromConfig(settingsData.restaurantConfig));
    setRestaurantCategories(settingsData.restaurantConfig.categories);
    setTableKeys(settingsData.tableKeys);
  }, [settingsData]);

  const saveTableKeys = async () => {
    setActionLoading("save-table-keys", true);
    try {
      const response = await fetch("/api/table-keys", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantSlug, keys: tableKeys })
      });
      if (response.ok) setTableKeys(((await response.json()) as { keys: Record<string, string> }).keys);
    } finally {
      setActionLoading("save-table-keys", false);
    }
  };

  const updateHeroButton = (index: number, patch: Partial<EditableHeroButton>) => {
    setRestaurantForm((value) => ({
      ...value,
      hero: {
        ...value.hero,
        buttons: value.hero.buttons.map((button, buttonIndex) => buttonIndex === index ? { ...button, ...patch } : button)
      }
    }));
  };

  const saveRestaurant = async () => {
    const buttons = restaurantForm.hero.buttons
      .map((button): HeroButton | null => {
        const label = button.label.trim();
        if (!label) return null;
        if (button.kind === "category" && button.target.trim()) {
          return { label, kind: "category", target: button.target.trim(), variant: button.variant };
        }
        if (button.kind === "phone") {
          return { label, kind: "phone", variant: button.variant };
        }
        if (button.kind === "link" && button.href.trim()) {
          return { label, kind: "link", href: button.href.trim(), variant: button.variant };
        }
        return null;
      })
      .filter((button): button is HeroButton => Boolean(button));

    setActionLoading("save-restaurant", true);
    try {
      const restaurantParam = `?restaurant=${encodeURIComponent(restaurantSlug)}`;
      const response = await fetch(`/api/restaurant${restaurantParam}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: restaurantForm.name,
          logo: restaurantForm.logo,
          logoAlt: restaurantForm.logoAlt,
          heroVideo: restaurantForm.heroVideo,
          phone: restaurantForm.phone,
          landingHeading: restaurantForm.landingHeading,
          metaDescription: restaurantForm.metaDescription,
          orderingEnabled: restaurantForm.orderingEnabled,
          secureOrdering: restaurantForm.secureOrdering,
          tableTokenDurationMinutes: Number(restaurantForm.tableTokenDurationMinutes),
          hero: {
            eyebrow: restaurantForm.hero.eyebrow,
            footer: restaurantForm.hero.footer,
            backgroundImage: restaurantForm.hero.backgroundImage,
            buttons
          }
        })
      });
      if (response.ok) {
        setRestaurantForm(restaurantFormFromConfig((await response.json()) as RestaurantConfig));
        const settingsResponse = await fetch("/api/settings", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ total_tables: totalTables, restaurantSlug })
        });
        if (settingsResponse.ok) onSettings(((await settingsResponse.json()) as { settings: { total_tables: number } }).settings);
      }
    } finally {
      setActionLoading("save-restaurant", false);
    }
  };

  const changePassword = async () => {
    if (!passwordForm.currentPassword || !passwordForm.newPassword || !passwordForm.confirmPassword) {
      toast.error("Tüm şifre alanlarını doldurun.");
      return;
    }
    if (passwordForm.newPassword.length < 8) {
      toast.error("Yeni şifre en az 8 karakter olmalı.");
      return;
    }
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      toast.error("Yeni şifre tekrarı eşleşmiyor.");
      return;
    }
    setActionLoading("change-password", true);
    try {
      const response = await fetch("/api/auth/password", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...passwordForm, restaurantSlug })
      });
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error || "Şifre değiştirilemedi.");
      setPasswordForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
      toast.success("Admin şifreniz güncellendi.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Şifre değiştirilemedi.");
    } finally {
      setActionLoading("change-password", false);
    }
  };

  const add = async () => {
    if (!newStaff.name.trim() || !newStaff.password) return;
    setActionLoading("add-staff", true);
    try {
      await fetch("/api/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...newStaff, restaurantSlug })
      });
      setNewStaff({ name: "", password: "", role: "garson" });
      await load();
    } finally {
      setActionLoading("add-staff", false);
    }
  };

  const remove = async (id: string) => {
    setActionLoading(`remove-staff-${id}`, true);
    try {
      await fetch(`/api/staff?id=${encodeURIComponent(id)}&restaurant=${encodeURIComponent(restaurantSlug)}`, { method: "DELETE" });
      await load();
    } finally {
      setActionLoading(`remove-staff-${id}`, false);
    }
  };

  const resetProductForm = () => {
    setEditingProductId(null);
    setProductForm(emptyProductForm(restaurantCategories));
  };

  const editProduct = (product: Product) => {
    setEditingProductId(product.id);
    setProductForm({
      id: product.id,
      name: product.name,
      category: product.category,
      subcategory: product.subcategory ?? "",
      description: product.description,
      price: String(product.price),
      image: product.image,
      station: product.station ?? "",
      nutrition: {
        calories: String(product.nutrition.calories || ""),
        protein: String(product.nutrition.protein || ""),
        fat: String(product.nutrition.fat || ""),
        carbohydrates: String(product.nutrition.carbohydrates || ""),
        fiber: String(product.nutrition.fiber || "")
      }
    });
  };

  const saveProduct = async () => {
    const payload = {
      id: productForm.id.trim() || undefined,
      name: productForm.name.trim(),
      category: productForm.category,
      subcategory: productForm.subcategory.trim(),
      description: productForm.description.trim(),
      price: Number(productForm.price),
      image: productForm.image.trim(),
      station: productForm.station || null,
      nutrition: {
        calories: Number(productForm.nutrition.calories),
        protein: Number(productForm.nutrition.protein),
        fat: Number(productForm.nutrition.fat),
        carbohydrates: Number(productForm.nutrition.carbohydrates),
        fiber: Number(productForm.nutrition.fiber)
      }
    };
    setActionLoading("save-product", true);
    try {
      const response = await fetch("/api/products", {
        method: editingProductId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, restaurantSlug })
      });
      if (!response.ok) return;
      resetProductForm();
      await load();
    } finally {
      setActionLoading("save-product", false);
    }
  };

  const deleteMenuProduct = async () => {
    if (!deleteProductTarget) return;
    setActionLoading("delete-product", true);
    try {
      await fetch(`/api/products?id=${encodeURIComponent(deleteProductTarget.id)}&restaurant=${encodeURIComponent(restaurantSlug)}`, { method: "DELETE" });
      setDeleteProductTarget(null);
      if (editingProductId === deleteProductTarget.id) resetProductForm();
      await load();
    } finally {
      setActionLoading("delete-product", false);
    }
  };

  const uploadProductImage = async (file: File | null) => {
    if (!file) return;
    setUploadingImage(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("restaurantSlug", restaurantSlug);
      const response = await fetch("/api/uploads/menu-image", { method: "POST", body: formData });
      if (!response.ok) return;
      const json = (await response.json()) as { url: string };
      setProductForm((value) => ({ ...value, image: json.url }));
    } finally {
      setUploadingImage(false);
    }
  };

  const station = async (id: string, value: Product["station"]) => {
    setActionLoading(`product-station-${id}-${value}`, true);
    try {
      await fetch("/api/products", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, station: value, restaurantSlug })
      });
      await load();
    } finally {
      setActionLoading(`product-station-${id}-${value}`, false);
    }
  };

  const setDisabled = async (product: Product, mode: "today" | "forever" | null) => {
    setActionLoading(`product-disabled-${product.id}-${mode ?? "null"}`, true);
    try {
      const disabledUntil = mode === "today" ? endOfTodayIstanbul() : null;
      const product_key = productKey(product.name);
      if (mode === null) {
        await fetch(`/api/product-availability?product_key=${encodeURIComponent(product_key)}&restaurant=${encodeURIComponent(restaurantSlug)}`, { method: "DELETE" });
      } else {
        await fetch("/api/product-availability", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ product_key, disabled: true, disabled_mode: mode, disabled_until: disabledUntil, restaurantSlug })
        });
      }
      await load();
    } finally {
      setActionLoading(`product-disabled-${product.id}-${mode ?? "null"}`, false);
    }
  };

  return (
    <main className="relative mx-auto max-w-6xl space-y-6 px-4 py-5">
      <RefreshIndicator visible={settingsQuery.isFetching && Boolean(settingsQuery.data)} />
      <nav className="no-scrollbar flex gap-2 overflow-x-auto border-b border-border" aria-label="Ayarlar bölümleri">
        {[
          ["restaurant", "Restoran"],
          ["qr", "QR / NFC"],
          ["staff", "Personel"],
          ["products", "Ürünler"],
          ["stations", "Mutfak / Bar"],
          ["security", "Güvenlik"]
        ].map(([key, label]) => (
          <button key={key} onClick={() => setSettingsTab(key as typeof settingsTab)} className={cn("shrink-0 border-b-2 px-4 py-2 text-sm font-bold", settingsTab === key ? "border-primary text-primary" : "border-transparent text-muted-foreground")}>{label}</button>
        ))}
      </nav>
      {settingsTab === "restaurant" ? (       
      <section className="rounded-3xl border border-border bg-card p-5 shadow-[var(--shadow-soft)]">
        <h2 className="text-xl font-bold">Restoran Ayarları</h2>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <label className="grid gap-1">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Restoran Adı</span>
            <input value={restaurantForm.name} onChange={(event) => setRestaurantForm((value) => ({ ...value, name: event.target.value }))} className="h-11 rounded-xl border border-border bg-background px-3" />
          </label>
          <label className="grid gap-1">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Logo URL</span>
            <input value={restaurantForm.logo} onChange={(event) => setRestaurantForm((value) => ({ ...value, logo: event.target.value }))} className="h-11 rounded-xl border border-border bg-background px-3" />
          </label>
          <label className="grid gap-1">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Logo Alt Metni</span>
            <input value={restaurantForm.logoAlt} onChange={(event) => setRestaurantForm((value) => ({ ...value, logoAlt: event.target.value }))} className="h-11 rounded-xl border border-border bg-background px-3" />
          </label>
          <label className="grid gap-1">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Telefon</span>
            <input value={restaurantForm.phone} onChange={(event) => setRestaurantForm((value) => ({ ...value, phone: event.target.value }))} className="h-11 rounded-xl border border-border bg-background px-3" />
          </label>
          <label className="grid gap-1 md:col-span-2">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Hero Video URL</span>
            <input value={restaurantForm.heroVideo} onChange={(event) => setRestaurantForm((value) => ({ ...value, heroVideo: event.target.value }))} className="h-11 rounded-xl border border-border bg-background px-3" />
          </label>
          <label className="grid gap-1 md:col-span-2">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Hero Arka Plan Görseli</span>
            <input value={restaurantForm.hero.backgroundImage} onChange={(event) => setRestaurantForm((value) => ({ ...value, hero: { ...value.hero, backgroundImage: event.target.value } }))} className="h-11 rounded-xl border border-border bg-background px-3" />
          </label>
          <label className="grid gap-1">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Hero Üst Yazı</span>
            <input value={restaurantForm.hero.eyebrow} onChange={(event) => setRestaurantForm((value) => ({ ...value, hero: { ...value.hero, eyebrow: event.target.value } }))} className="h-11 rounded-xl border border-border bg-background px-3" />
          </label>
          <label className="grid gap-1">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Hero Alt Yazı</span>
            <input value={restaurantForm.hero.footer} onChange={(event) => setRestaurantForm((value) => ({ ...value, hero: { ...value.hero, footer: event.target.value } }))} className="h-11 rounded-xl border border-border bg-background px-3" />
          </label>
          <label className="grid gap-1 md:col-span-2">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Meta Açıklama</span>
            <input value={restaurantForm.metaDescription} onChange={(event) => setRestaurantForm((value) => ({ ...value, metaDescription: event.target.value }))} className="h-11 rounded-xl border border-border bg-background px-3" />
          </label>
          <label className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background px-3 py-3 md:col-span-2">
            <span>
              <span className="block text-sm font-bold">Masada Sipariş</span>
              <span className="block text-xs text-muted-foreground">Kapalı olduğunda müşterilerin + Ekle düğmeleri görünmez.</span>
            </span>
            <input type="checkbox" checked={restaurantForm.orderingEnabled} onChange={(event) => setRestaurantForm((value) => ({ ...value, orderingEnabled: event.target.checked }))} className="h-5 w-5 accent-primary" />
          </label>
          <label className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background px-3 py-3 md:col-span-2">
            <span>
              <span className="block text-sm font-bold">Güvenli Sipariş</span>
              <span className="block text-xs text-muted-foreground">Açıkken yalnızca doğru masanın QR/NFC kodunu okutanlar sipariş verebilir.</span>
            </span>
            <input type="checkbox" checked={restaurantForm.secureOrdering} onChange={(event) => setRestaurantForm((value) => ({ ...value, secureOrdering: event.target.checked }))} className="h-5 w-5 accent-primary" />
          </label>
          <label className="grid gap-1">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">QR Oturum Süresi (dakika)</span>
            <input type="number" min={5} max={1440} value={restaurantForm.tableTokenDurationMinutes} onChange={(event) => setRestaurantForm((value) => ({ ...value, tableTokenDurationMinutes: event.target.value }))} className="h-11 rounded-xl border border-border bg-background px-3 font-bold" />
          </label>
        </div>
        <div className="mt-4 grid gap-3">
          <h3 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">Hero Butonları</h3>
          {restaurantForm.hero.buttons.map((button, index) => (
            <div key={index} className="grid gap-2 rounded-2xl border border-border bg-background p-3 md:grid-cols-[1fr_130px_1fr_130px]">
              <input value={button.label} onChange={(event) => updateHeroButton(index, { label: event.target.value })} placeholder="Buton yazısı" className="h-11 rounded-xl border border-border bg-card px-3" />
              <select value={button.kind} onChange={(event) => updateHeroButton(index, { kind: event.target.value as EditableHeroButton["kind"] })} className="h-11 rounded-xl border border-border bg-card px-3">
                <option value="category">Kategori</option>
                <option value="phone">Telefon</option>
                <option value="link">Link</option>
              </select>
              {button.kind === "category" ? (
                <select value={button.target} onChange={(event) => updateHeroButton(index, { target: event.target.value })} className="h-11 rounded-xl border border-border bg-card px-3">
                  <option value="">Kategori seç</option>
                  {restaurantCategories.map((category) => <option key={category.id} value={category.id}>{category.label}</option>)}
                </select>
              ) : button.kind === "link" ? (
                <input value={button.href} onChange={(event) => updateHeroButton(index, { href: event.target.value })} placeholder="https://..." className="h-11 rounded-xl border border-border bg-card px-3" />
              ) : (
                <div className="flex h-11 items-center rounded-xl border border-border bg-card px-3 text-sm text-muted-foreground">Telefonu kullanır</div>
              )}
              <select value={button.variant} onChange={(event) => updateHeroButton(index, { variant: event.target.value as EditableHeroButton["variant"] })} className="h-11 rounded-xl border border-border bg-card px-3">
                <option value="primary">Birincil</option>
                <option value="secondary">İkincil</option>
              </select>
            </div>
          ))}
        </div>
        <button onClick={saveRestaurant} disabled={loadingActions["save-restaurant"]} className="mt-4 h-11 rounded-xl bg-primary px-5 text-sm font-bold text-primary-foreground flex items-center justify-center gap-2">
          {loadingActions["save-restaurant"] ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Restoranı Kaydet
        </button>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="grid gap-1">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Masa Sayısı</span>
            <input disabled={loadingActions["save-restaurant"]} value={totalTables} onChange={(event) => setTotalTables(Number(event.target.value))} type="number" min={1} max={200} className="h-11 w-32 rounded-xl border border-border bg-background px-3 font-bold" />
          </label>
          <p className="pb-2 text-xs text-muted-foreground">Restoranı Kaydet ile birlikte kaydedilir.</p>
        </div>
      </section>
      ) : null}

      {settingsTab === "security" ? (
      <section className="rounded-3xl border border-border bg-card p-5 shadow-[var(--shadow-soft)]">
        <div className="mb-4 flex items-center gap-2">
          <Lock className="h-5 w-5 text-primary" />
          <div>
            <h2 className="text-xl font-bold">Admin şifresini değiştir</h2>
            <p className="mt-1 text-sm text-muted-foreground">Bu işlem yalnızca şu anda giriş yapan admin hesabını günceller.</p>
          </div>
        </div>
        <div className="grid max-w-xl gap-3">
          <label className="grid gap-1">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Mevcut şifre</span>
            <input type="password" autoComplete="current-password" value={passwordForm.currentPassword} onChange={(event) => setPasswordForm((value) => ({ ...value, currentPassword: event.target.value }))} className="h-11 rounded-xl border border-border bg-background px-3" />
          </label>
          <label className="grid gap-1">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Yeni şifre</span>
            <input type="password" autoComplete="new-password" minLength={8} value={passwordForm.newPassword} onChange={(event) => setPasswordForm((value) => ({ ...value, newPassword: event.target.value }))} className="h-11 rounded-xl border border-border bg-background px-3" />
          </label>
          <label className="grid gap-1">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Yeni şifre tekrarı</span>
            <input type="password" autoComplete="new-password" minLength={8} value={passwordForm.confirmPassword} onChange={(event) => setPasswordForm((value) => ({ ...value, confirmPassword: event.target.value }))} className="h-11 rounded-xl border border-border bg-background px-3" />
          </label>
          <button onClick={changePassword} disabled={loadingActions["change-password"]} className="h-11 w-fit rounded-xl bg-primary px-5 text-sm font-bold text-primary-foreground disabled:opacity-50">
            {loadingActions["change-password"] ? <Loader2 className="h-4 w-4 animate-spin" /> : "Şifreyi güncelle"}
          </button>
        </div>
      </section>
      ) : null}

      {settingsTab === "qr" ? (
      <section className="rounded-3xl border border-border bg-card p-5 shadow-[var(--shadow-soft)]">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold">Masa QR/NFC Anahtarları</h2>
            <p className="mt-1 text-sm text-muted-foreground">Her masa için kullanılan anahtarı görüntüleyin veya değiştirin.</p>
          </div>
          <button onClick={saveTableKeys} disabled={loadingActions["save-table-keys"]} className="h-10 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-40">
            {loadingActions["save-table-keys"] ? <Loader2 className="h-4 w-4 animate-spin" /> : "Anahtarları Kaydet"}
          </button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Object.entries(tableKeys).map(([table, key]) => (
            <label key={table} className="grid gap-1">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Masa {table}</span>
              <input value={key} onChange={(event) => setTableKeys((value) => ({ ...value, [table]: event.target.value }))} className="h-10 rounded-xl border border-border bg-background px-3 font-mono text-xs" />
            </label>
          ))}
        </div>
      </section>
      ) : null}

      {settingsTab === "staff" ? (
      <section className="rounded-3xl border border-border bg-card p-5 shadow-[var(--shadow-soft)]">
        <div className="mb-4 flex items-center gap-2">
          <Users className="h-5 w-5 text-primary" />
          <h2 className="text-xl font-bold">Personel</h2>
        </div>
        <div className="grid gap-2 sm:grid-cols-[1fr_1fr_160px_auto]">
          <input disabled={loadingActions["add-staff"]} value={newStaff.name} onChange={(event) => setNewStaff((value) => ({ ...value, name: event.target.value }))} placeholder="Ad" className="h-11 rounded-xl border border-border bg-background px-3" />
          <input disabled={loadingActions["add-staff"]} value={newStaff.password} onChange={(event) => setNewStaff((value) => ({ ...value, password: event.target.value }))} placeholder="Şifre" type="password" className="h-11 rounded-xl border border-border bg-background px-3" />
          <select disabled={loadingActions["add-staff"]} value={newStaff.role} onChange={(event) => setNewStaff((value) => ({ ...value, role: event.target.value as StaffRole }))} className="h-11 rounded-xl border border-border bg-background px-3">
            {Object.entries(roleLabels).filter(([role]) => role !== "admin").map(([role, label]) => <option key={role} value={role}>{label}</option>)}
          </select>
          <button onClick={add} disabled={loadingActions["add-staff"]} className="h-11 rounded-xl bg-primary px-5 text-sm font-bold text-primary-foreground flex items-center justify-center gap-2">
            {loadingActions["add-staff"] ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Ekle
          </button>
        </div>
        <ul className="mt-4 divide-y divide-border rounded-2xl border border-border">
          {staff.map((member) => (
            <li key={member.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <div>
                <p className="font-bold">{member.name}</p>
                <p className="text-xs uppercase tracking-wider text-muted-foreground">{roleLabels[member.role]}</p>
              </div>
              {member.role !== "admin" ? (
                <button onClick={() => remove(member.id)} disabled={loadingActions[`remove-staff-${member.id}`]} className="rounded-lg p-2 text-destructive hover:bg-destructive/10 disabled:opacity-40 flex items-center justify-center">
                  {loadingActions[`remove-staff-${member.id}`] ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      </section>
      ) : null}

      {settingsTab === "products" ? (
      <section className="rounded-3xl border border-border bg-card p-5 shadow-[var(--shadow-soft)]">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold">Menü Ürünleri</h2>
            <p className="mt-1 text-sm text-muted-foreground">Ürün ekleyin, düzenleyin veya menüden kaldırın.</p>
          </div>
          <button onClick={() => { resetProductForm(); setIsProductModalOpen(true); }} className="rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground">
            Yeni Ürün Ekle
          </button>
        </div>

        {isProductModalOpen ? (
          <div className="fixed inset-0 z-[60] flex items-end bg-black/50 sm:items-center sm:justify-center">
            <button className="absolute inset-0 cursor-default" onClick={() => setIsProductModalOpen(false)} aria-label="Kapat" />
            <article className="relative max-h-[92vh] w-full overflow-hidden rounded-t-3xl bg-card shadow-2xl sm:max-w-3xl sm:rounded-3xl">
              <header className="flex items-center gap-3 border-b border-border bg-card px-5 py-4">
                <div className="min-w-0 flex-1">
                  <h2 className="truncate font-display text-2xl font-bold text-primary">
                    {editingProductId ? "Ürünü Düzenle" : "Yeni Ürün Ekle"}
                  </h2>
                </div>
                <button onClick={() => setIsProductModalOpen(false)} className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary" aria-label="Kapat">
                  <X className="h-5 w-5" />
                </button>
              </header>

              <div className="max-h-[75vh] overflow-y-auto p-5">
                <div className="grid gap-5 2xl:grid-cols-[minmax(0,1fr)_260px]">
                  <div className="grid content-start gap-4">
                    <div className="grid gap-4 md:grid-cols-2">
                      <label className="flex flex-col gap-1">
                        <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Ürün Adı</span>
                        <input disabled={loadingActions["save-product"]} value={productForm.name} onChange={(event) => setProductForm((value) => ({ ...value, name: event.target.value }))} className="h-11 rounded-xl border border-border bg-background px-3" />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Kategori</span>
                        <select disabled={loadingActions["save-product"]} value={productForm.category} onChange={(event) => setProductForm((value) => ({ ...value, category: event.target.value }))} className="h-11 rounded-xl border border-border bg-background px-3">
                          {restaurantCategories.map((category) => <option key={category.id} value={category.id}>{category.label}</option>)}
                        </select>
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Fiyat</span>
                        <input disabled={loadingActions["save-product"]} value={productForm.price} onChange={(event) => setProductForm((value) => ({ ...value, price: event.target.value.replace(",", ".") }))} inputMode="decimal" className="h-11 rounded-xl border border-border bg-background px-3" />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Fiş Ekranı</span>
                        <select disabled={loadingActions["save-product"]} value={productForm.station} onChange={(event) => setProductForm((value) => ({ ...value, station: event.target.value as ProductForm["station"] }))} className="h-11 rounded-xl border border-border bg-background px-3">
                          <option value="">Yok</option>
                          <option value="kitchen">Mutfak</option>
                          <option value="bar">Bar</option>
                        </select>
                      </label>
                    </div>
                    <div className="grid gap-4 md:grid-cols-2">
                      <label className="flex flex-col gap-1">
                        <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Alt Kategori</span>
                        <input disabled={loadingActions["save-product"]} value={productForm.subcategory} onChange={(event) => setProductForm((value) => ({ ...value, subcategory: event.target.value }))} className="h-11 rounded-xl border border-border bg-background px-3" />
                      </label>
                      <label className="flex flex-col gap-1 md:row-span-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Açıklama</span>
                        <textarea disabled={loadingActions["save-product"]} value={productForm.description} onChange={(event) => setProductForm((value) => ({ ...value, description: event.target.value }))} rows={5} className="min-h-28 rounded-xl border border-border bg-background px-3 py-2" />
                      </label>
                    </div>
	                    <div className="grid gap-3 rounded-2xl border border-border bg-secondary/30 p-3 md:grid-cols-5">
                      {[
                        ["calories", "Kalori"],
                        ["protein", "Protein"],
                        ["fat", "Yağ"],
                        ["carbohydrates", "Karbonhidrat"],
                        ["fiber", "Lif"]
                      ].map(([key, label]) => (
                        <label key={key} className="flex flex-col gap-1">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{label}</span>
                          <input
                            disabled={loadingActions["save-product"]}
                            value={productForm.nutrition[key as keyof ProductForm["nutrition"]]}
                            onChange={(event) => setProductForm((value) => ({
                              ...value,
                              nutrition: {
                                ...value.nutrition,
                                [key]: event.target.value.replace(",", ".")
                              }
                            }))}
                            inputMode="decimal"
                            className="h-10 rounded-xl border border-border bg-background px-3 text-sm"
                          />
                        </label>
                      ))}
                    </div>
                  </div>

                  <div className="grid content-start gap-3 md:grid-cols-[220px_1fr] 2xl:grid-cols-1">
                    <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-secondary">
                      {productForm.image ? <Image src={productForm.image} alt="" fill className="object-cover" /> : null}
                    </div>
                    <div className="grid content-start gap-3">
                      <label className="flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-secondary px-4 text-sm font-bold text-foreground">
                        <Upload className="h-4 w-4" />
                        {uploadingImage ? "Yükleniyor..." : "Görsel Yükle"}
                        <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" className="sr-only" onChange={(event) => uploadProductImage(event.target.files?.[0] ?? null)} />
                      </label>
                      <button onClick={async () => { await saveProduct(); setIsProductModalOpen(false); }} disabled={uploadingImage || loadingActions["save-product"]} className="h-11 rounded-xl bg-primary px-5 text-sm font-bold text-primary-foreground disabled:opacity-50 flex items-center justify-center gap-2">
                        {loadingActions["save-product"] ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                        {editingProductId ? "Güncelle" : "Ekle"}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </article>
          </div>
        ) : null}

        <div className="mt-4 space-y-3">
          {restaurantCategories.map((category) => {
            const rows = products.filter((product) => product.category === category.id);
            if (!rows.length) return null;
            const expanded = expandedProductCategories[category.id] ?? false;
            const splitBySubcategory = rows.some((product) => product.subcategory?.trim());
            return (
              <section key={category.id} className="overflow-hidden rounded-2xl border border-border">
                <button
                  onClick={() => setExpandedProductCategories((value) => ({ ...value, [category.id]: !expanded }))}
                  className="flex w-full items-center justify-between gap-3 bg-secondary/60 px-4 py-3 text-left"
                >
                  <span className="font-bold">{category.label}</span>
                  <span className="rounded-full bg-card px-2 py-1 text-xs font-bold text-muted-foreground">{rows.length} ürün</span>
                </button>
                {expanded ? (
                  <div className="divide-y divide-border">
                    {(splitBySubcategory ? groupProductsBySubcategory(rows) : [{ label: "", products: rows }]).map((group) => (
                      <section key={group.label || category.id}>
                        {group.label ? <h3 className="bg-background px-4 py-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">{group.label}</h3> : null}
                        <ul className="divide-y divide-border">
                          {group.products.map((product) => (
                            <li key={product.id} className="grid gap-3 px-4 py-3 sm:grid-cols-[64px_1fr_auto]">
                              <div className="relative h-16 w-16 overflow-hidden rounded-xl bg-secondary">
                                <Image src={product.image} alt={product.name} fill className="object-cover" />
                              </div>
                              <div className="min-w-0">
                                <p className="break-words font-bold">{product.name}</p>
                                <p className="text-xs text-muted-foreground">{product.subcategory ? `${product.subcategory} · ` : ""}{currency(product.price)}</p>
                                <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{product.description}</p>
                              </div>
                              <div className="flex items-center gap-2 sm:justify-end">
                                <button onClick={() => { editProduct(product); setIsProductModalOpen(true); }} className="rounded-lg bg-secondary px-3 py-2 text-xs font-bold">Düzenle</button>
                                <button onClick={() => setDeleteProductTarget(product)} className="rounded-lg bg-destructive/10 px-3 py-2 text-xs font-bold text-destructive">Sil</button>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </section>
                    ))}
                  </div>
                ) : null}
              </section>
            );
          })}
        </div>
      </section>
      ) : null}

      {settingsTab === "stations" ? (
      <section className="rounded-3xl border border-border bg-card p-5 shadow-[var(--shadow-soft)]">
        <h2 className="text-xl font-bold">Mutfak / Bar Eşleme</h2>
        <div className="mt-4 space-y-4">
          {restaurantCategories.map((category) => {
            const rows = products.filter((product) => product.category === category.id);
            if (!rows.length) return null;
            return (
              <div key={category.id}>
                <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">{category.label}</h3>
                <ul className="divide-y divide-border rounded-2xl border border-border">
                  {rows.map((product) => {
                    const key = productKey(product.name);
                    const productAvailability = availability[key] ?? product.availability ?? null;
                    const disabled = isAvailabilityDisabled(productAvailability);
                    return (
                    <li key={product.id} className={cn("grid gap-3 px-4 py-3 sm:grid-cols-[1fr_auto]", disabled && "bg-destructive/5")}>
                      <div className="min-w-0">
                        <span className="break-words font-medium">{product.name}</span>
                        <div className="mt-1 flex flex-wrap gap-1.5">
                          {disabled ? <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-[10px] font-bold uppercase text-destructive">Kapalı</span> : <span className="rounded-full bg-[color:var(--success)]/15 px-2 py-0.5 text-[10px] font-bold uppercase text-[color:var(--success)]">Aktif</span>}
                        </div>
                      </div>
                      <div className="flex flex-wrap justify-start gap-1.5 sm:justify-end">
                        {[
                          { value: null, label: "-" },
                          { value: "kitchen" as const, label: "Mutfak" },
                          { value: "bar" as const, label: "Bar" }
                        ].map((item) => {
                          const actionKey = `product-station-${product.id}-${item.value}`;
                          const isBtnLoading = loadingActions[actionKey] ?? false;
                          return (
                            <button
                              key={item.label}
                              disabled={isBtnLoading}
                              onClick={() => station(product.id, item.value)}
                              className={cn("rounded-lg px-2.5 py-1.5 text-[11px] font-bold flex items-center gap-1 disabled:opacity-40", product.station === item.value ? "bg-primary text-primary-foreground" : "bg-secondary text-foreground")}
                            >
                              {isBtnLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                              {item.label}
                            </button>
                          );
                        })}
                        {[
                          { mode: "today" as const, label: "Bugün Kapat" },
                          { mode: "forever" as const, label: "Süresiz" },
                          { mode: null, label: "Aktif Et" }
                        ].map((item) => {
                          const actionKey = `product-disabled-${product.id}-${item.mode ?? "null"}`;
                          const isBtnLoading = loadingActions[actionKey] ?? false;
                          const isDestructive = item.mode !== null;
                          return (
                            <button
                              key={item.label}
                              disabled={isBtnLoading}
                              onClick={() => setDisabled(product, item.mode)}
                              className={cn(
                                "rounded-lg px-2.5 py-1.5 text-[11px] font-bold flex items-center gap-1 disabled:opacity-40",
                                isDestructive ? "bg-destructive/10 text-destructive" : "bg-secondary text-foreground"
                              )}
                            >
                              {isBtnLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                              {item.label}
                            </button>
                          );
                        })}
                      </div>
                    </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      </section>
      ) : null}

      {deleteProductTarget ? (
        <ConfirmModal
          title="Ürünü Sil"
          message={`${deleteProductTarget.name} menüden kaldırılsın mı?`}
          confirmLabel="Ürünü Sil"
          onCancel={() => setDeleteProductTarget(null)}
          onConfirm={deleteMenuProduct}
        />
      ) : null}
    </main>
  );
}

function LogsView({ restaurantSlug }: { restaurantSlug: string }) {
  const logsQuery = useQuery({
    queryKey: ["logs", restaurantSlug],
    queryFn: async () => {
      const response = await fetch(`/api/logs?restaurant=${encodeURIComponent(restaurantSlug)}`);
      if (!response.ok) throw new Error("İşlem geçmişi alınamadı.");
      return (await response.json()) as { logs: OperationLog[] };
    }
  });
  const logs = logsQuery.data?.logs ?? [];
  return (
    <main className="relative mx-auto max-w-3xl px-4 py-5">
      <RefreshIndicator visible={logsQuery.isFetching && Boolean(logsQuery.data)} />
      <div className="mb-4 flex items-center gap-2">
        <h2 className="font-display text-2xl font-bold uppercase tracking-wider text-primary">İşlem Geçmişi</h2>
        <button onClick={() => downloadRowsAsCsv("islem-gecmisi.csv", [["Tarih", "Masa", "İşlem", "Personel", "Tutar"], ...logs.map((log) => [log.created_at, log.table_no ?? "", log.action_type, log.staff_name ?? "", log.amount ?? ""])])} className="ml-auto inline-flex items-center gap-1.5 rounded-xl bg-secondary px-3 py-2 text-xs font-bold"><Download className="h-3.5 w-3.5" /> Excel</button>
      </div>
      <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
        {logs.map((log) => (
          <li key={log.id} className="flex items-center gap-3 px-4 py-3 text-sm">
            <span className="w-20 shrink-0 text-xs text-muted-foreground">{displayTime(log.created_at)}</span>
            <span className="w-16 shrink-0 font-display text-primary">{log.table_no ? `Masa ${log.table_no}` : ""}</span>
            <span className="min-w-0 flex-1 truncate">{log.action_type}</span>
            {log.staff_name ? <span className="max-w-32 truncate text-xs font-semibold text-muted-foreground">{log.staff_name}</span> : null}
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

function downloadRowsAsCsv(filename: string, rows: Array<Array<string | number | null | undefined>>) {
  const escape = (value: string | number | null | undefined) => {
    const text = String(value ?? "");
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const content = `\uFEFF${rows.map((row) => row.map(escape).join(",")).join("\n")}`;
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function ExpenseBars({ title, rows }: { title: string; rows: Array<{ label: string; value: number }> }) {
  const max = Math.max(...rows.map((row) => row.value), 0);
  return (
    <div>
      <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">{title}</h3>
      {rows.length ? <div className="space-y-2">{rows.slice(0, 8).map((row) => (
        <div key={row.label} className="grid grid-cols-[minmax(0,100px)_1fr_auto] items-center gap-2 text-xs">
          <span className="truncate font-semibold">{row.label}</span>
          <div className="h-2 overflow-hidden rounded-full bg-secondary"><div className="h-full rounded-full bg-primary" style={{ width: `${max ? Math.max(4, row.value / max * 100) : 0}%` }} /></div>
          <span className="font-bold tabular-nums">{currency(row.value)}</span>
        </div>
      ))}</div> : <p className="text-xs text-muted-foreground">Veri yok.</p>}
    </div>
  );
}

function expenseRangeBounds(range: "today" | "week" | "month" | "all") {
  if (range === "all") return { startIso: null, endIso: null };
  const now = new Date(Date.now() + 3 * 60 * 60 * 1000);
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const day = now.getUTCDate();
  const offset = range === "today" ? 0 : range === "month" ? day - 1 : (new Date(Date.UTC(year, month, day)).getUTCDay() + 6) % 7;
  const startUtc = Date.UTC(year, month, day - offset, 0, 0, 0, 0);
  const endUtc = Date.UTC(year, month, day + 1, 0, 0, 0, 0);
  return {
    startIso: new Date(startUtc - 3 * 60 * 60 * 1000).toISOString(),
    endIso: new Date(endUtc - 3 * 60 * 60 * 1000).toISOString()
  };
}

function endOfTodayIstanbul() {
  const now = new Date(Date.now() + 3 * 60 * 60 * 1000);
  const endUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0, 0);
  return new Date(endUtc - 3 * 60 * 60 * 1000).toISOString();
}

function groupProductsBySubcategory(products: Product[]) {
  const groups = new Map<string, Product[]>();
  for (const product of products) {
    const label = product.subcategory?.trim() || "Diğer";
    groups.set(label, [...(groups.get(label) ?? []), product]);
  }
  return Array.from(groups, ([label, products]) => ({ label, products }));
}

function variants(name: string) {
  return name.match(/^(.+?) \((.+)\)$/)?.[2]?.split(" • ") ?? [];
}
