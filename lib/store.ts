import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import { PrismaClient, Prisma } from "@prisma/client";
import {
  categories as defaultCategories,
  defaultRestaurantSlug,
  defaultSettings,
  defaultStaff,
  products as defaultProducts,
  restaurant as defaultRestaurant,
  tableKeys as defaultTableKeys
} from "./menu-data";
import type {
  AvailabilityMode,
  DayClosure,
  Expense,
  ExpenseCategory,
  ExpensePaymentType,
  HeroButton,
  ItemFlag,
  OperationLog,
  Order,
  OrderItem,
  OrderStatus,
  OrderType,
  Payment,
  PaymentType,
  Product,
  ProductAvailability,
  RestaurantConfig,
  RestaurantPublic,
  PushSubscriptionRecord,
  RestaurantSettings,
  StaffMember,
  StaffRole,
  StockItem,
  StockCategory,
  StockState,
  TableGroup
} from "./types";
import { isAvailabilityDisabled, productKey } from "./utils";
import { hashPassword } from "./password";

type EventPayload = { type: "orders" | "products" | "settings" | "logs" | "table_groups" | "availability" | "push" | "expenses" | "stock" | "restaurant"; restaurantSlug?: string; order?: Order };

type RestaurantScope = {
  restaurantId: string;
  slug: string;
  includeLegacy: boolean;
};

declare global {
  var __nfcTurkeyEmitter: EventEmitter | undefined;
  var __nfcTurkeyPrisma: PrismaClient | undefined;
  var __nfcTurkeyPool: Pool | undefined;
  var __nfcTurkeyDefaultSeedPromise: Promise<void> | undefined;
}

const emitter = globalThis.__nfcTurkeyEmitter ?? new EventEmitter();
emitter.setMaxListeners(100);
globalThis.__nfcTurkeyEmitter = emitter;

import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";

// Runtime queries must use Supabase's transaction pooler. The direct/session URL
// is reserved for Prisma CLI migrations because each serverless instance gets
// its own process and a session connection would exhaust the project pool.
const pool = globalThis.__nfcTurkeyPool ?? new Pool({
  connectionString: process.env.DATABASE_URL ?? process.env.DIRECT_URL,
  max: 3,
  idleTimeoutMillis: 10000,
  connectionTimeoutMillis: 10000
});
globalThis.__nfcTurkeyPool = pool;
const adapter = new PrismaPg(pool);

export const prisma = globalThis.__nfcTurkeyPrisma ?? new PrismaClient({ adapter });
globalThis.__nfcTurkeyPrisma = prisma;

const interactiveTransactionOptions = { maxWait: 10000, timeout: 15000 };

function withTransaction<T>(callback: (tx: Prisma.TransactionClient) => Promise<T>) {
  return prisma.$transaction(callback, interactiveTransactionOptions);
}

function dateOnly(value: Date) {
  return value.toISOString().split("T")[0];
}

function imageUrl(value: string) {
  if (!value || !value.includes(".public.blob.vercel-storage.com")) return value;
  if (/[?&]v=2(?:&|$)/.test(value)) return value;
  return `${value}${value.includes("?") ? "&" : "?"}v=2`;
}

function legacyRestaurantWhere(restaurantId: string, includeLegacy: boolean) {
  return includeLegacy ? { OR: [{ restaurant_id: restaurantId }, { restaurant_id: null }] } : { restaurant_id: restaurantId };
}

function normalizeHeroConfig(value: unknown, fallbackCategories: { id: string; label: string; image: string }[], phone: string): RestaurantPublic["hero"] {
  const raw = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const buttons = Array.isArray(raw.buttons)
    ? raw.buttons.map((button): HeroButton | null => {
      if (!button || typeof button !== "object") return null;
      const row = button as Record<string, unknown>;
      const label = typeof row.label === "string" ? row.label.trim() : "";
      const variant = row.variant === "secondary" ? "secondary" : "primary";
      if (!label) return null;
      if (row.kind === "category" && typeof row.target === "string" && row.target.trim()) {
        return { label, kind: "category", target: row.target.trim(), variant };
      }
      if (row.kind === "phone") return { label, kind: "phone", variant };
      if (row.kind === "link" && typeof row.href === "string" && row.href.trim()) {
        return { label, kind: "link", href: row.href.trim(), variant };
      }
      return null;
    }).filter((button): button is HeroButton => Boolean(button))
    : [];

  const drinksCategory = fallbackCategories.find((category) => category.id.toLocaleLowerCase("tr").includes("icecek"));
  const fallbackButtonRows: Array<HeroButton | null> = [
    fallbackCategories[0] ? { label: fallbackCategories[0].label, kind: "category", target: fallbackCategories[0].id, variant: "primary" } : null,
    phone ? { label: "İletişim", kind: "phone", variant: "secondary" } : null,
    drinksCategory
      ? { label: "İçecekler", kind: "category", target: drinksCategory.id, variant: "primary" }
      : fallbackCategories[1] ? { label: fallbackCategories[1].label, kind: "category", target: fallbackCategories[1].id, variant: "primary" } : null
  ];
  const fallbackButtons = fallbackButtonRows.filter((button): button is HeroButton => Boolean(button));

  return {
    eyebrow: typeof raw.eyebrow === "string" ? raw.eyebrow : "",
    footer: typeof raw.footer === "string" ? raw.footer : "NFC/QR Menü · Masada Sipariş",
    backgroundImage: typeof raw.backgroundImage === "string" && raw.backgroundImage.trim() ? imageUrl(raw.backgroundImage.trim()) : fallbackCategories[0]?.image,
    buttons: buttons.length ? buttons : fallbackButtons
  };
}

function toRestaurantPublic(row: any, tables: string[], categoriesForHero: { id: string; label: string; image: string }[] = []): RestaurantPublic {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    logo: imageUrl(row.logo),
    logoAlt: row.logo_alt,
    heroVideo: row.hero_video,
    contact: {
      phone: row.phone
    },
    landing: {
      heading: row.landing_heading
    },
    hero: normalizeHeroConfig(row.hero_config, categoriesForHero, row.phone),
    pageTitles: {
      customer: row.customer_title,
      admin: row.admin_title
    },
    metaDescription: row.meta_description,
    orderingEnabled: row.ordering_enabled ?? true,
    secureOrdering: row.secure_ordering ?? true,
    tableTokenDurationMinutes: row.table_token_duration_minutes ?? 60,
    tables
  };
}

function defaultRestaurantCreateData() {
  return {
    id: id(),
    slug: defaultRestaurantSlug,
    name: defaultRestaurant.name,
    logo: defaultRestaurant.logo,
    logo_alt: defaultRestaurant.logoAlt,
    hero_video: defaultRestaurant.heroVideo,
    phone: defaultRestaurant.contact.phone,
    landing_heading: defaultRestaurant.landing.heading,
    hero_config: defaultRestaurant.hero as unknown as Prisma.InputJsonValue,
    customer_title: defaultRestaurant.pageTitles.customer,
    admin_title: defaultRestaurant.pageTitles.admin,
    meta_description: defaultRestaurant.metaDescription,
    ordering_enabled: defaultRestaurant.orderingEnabled,
    secure_ordering: defaultRestaurant.secureOrdering,
    table_token_duration_minutes: defaultRestaurant.tableTokenDurationMinutes,
    is_default: true
  };
}

async function seedRestaurantDefaults(restaurantId: string) {
  await Promise.all(defaultCategories.map((category, index) =>
    prisma.restaurantCategory.upsert({
      where: { restaurant_id_category_id: { restaurant_id: restaurantId, category_id: category.id } },
      create: {
        id: id(),
        restaurant_id: restaurantId,
        category_id: category.id,
        label: category.label,
        image_url: category.image,
        dark: Boolean(category.dark),
        sort_order: index
      },
      update: {
        label: category.label,
        image_url: category.image,
        dark: Boolean(category.dark),
        sort_order: index
      }
    })
  ));

  await Promise.all(Object.entries(defaultTableKeys).map(([table_no, secret_key]) =>
    prisma.restaurantTableKey.upsert({
      where: { restaurant_id_table_no: { restaurant_id: restaurantId, table_no } },
      create: { id: id(), restaurant_id: restaurantId, table_no, secret_key },
      update: { secret_key }
    })
  ));

  const exactProducts = await prisma.product.count({ where: { restaurant_id: restaurantId } });
  const legacyProducts = await prisma.product.count({ where: { restaurant_id: null } });
  if (exactProducts === 0 && legacyProducts === 0) {
    await prisma.product.createMany({
      data: defaultProducts.map((product) => ({
        id: product.id,
        restaurant_id: restaurantId,
        name: product.name,
        category: product.category,
        description: product.description,
        price: product.price,
        image_url: product.image,
        station: product.station,
        subcategory: product.subcategory,
        calories: product.nutrition?.calories ?? 0,
        protein: product.nutrition?.protein ?? 0,
        fat: product.nutrition?.fat ?? 0,
        carbohydrates: product.nutrition?.carbohydrates ?? 0,
        fiber: product.nutrition?.fiber ?? 0,
        options: (product.options as unknown) as Prisma.InputJsonValue,
        stock_state: product.stockState
      })),
      skipDuplicates: true
    });
  }

  const exactStaff = await prisma.staff.count({ where: { restaurant_id: restaurantId } });
  const legacyStaff = await prisma.staff.count({ where: { restaurant_id: null } });
  if (exactStaff === 0 && legacyStaff === 0) {
    await prisma.staff.createMany({
      data: defaultStaff.map((staff) => ({ ...staff, id: id(), restaurant_id: restaurantId, password: hashPassword(staff.password) })),
      skipDuplicates: true
    });
  }
}

export async function ensureDefaultRestaurant() {
  let restaurant = await prisma.restaurant.findFirst({ where: { is_default: true }, orderBy: { created_at: "asc" } });
  if (!restaurant) {
    restaurant = await prisma.restaurant.findUnique({ where: { slug: defaultRestaurantSlug } });
  }
  if (!restaurant) {
    restaurant = await prisma.restaurant.create({ data: defaultRestaurantCreateData() });
  }
  if (!globalThis.__nfcTurkeyDefaultSeedPromise) {
    globalThis.__nfcTurkeyDefaultSeedPromise = seedRestaurantDefaults(restaurant.id);
  }
  await globalThis.__nfcTurkeyDefaultSeedPromise;
  return restaurant;
}

export async function restaurantSlugExists(slug?: string | null) {
  const normalizedSlug = slug?.trim().toLocaleLowerCase("tr-TR");
  if (!normalizedSlug) return false;
  await ensureDefaultRestaurant();
  const restaurant = await prisma.restaurant.findUnique({ where: { slug: normalizedSlug }, select: { id: true } });
  return Boolean(restaurant);
}

export async function getRestaurantScope(slug?: string | null): Promise<RestaurantScope> {
  const fallback = await ensureDefaultRestaurant();
  const normalizedSlug = slug?.trim().toLocaleLowerCase("tr-TR");
  const restaurant = normalizedSlug ? await prisma.restaurant.findUnique({ where: { slug: normalizedSlug } }) : fallback;
  if (normalizedSlug && !restaurant) throw new Error("Restoran bulunamadı.");
  const resolved = restaurant ?? fallback;
  return {
    restaurantId: resolved.id,
    slug: resolved.slug,
    includeLegacy: resolved.id === fallback.id
  };
}

export async function getRestaurantConfig(slug?: string | null): Promise<RestaurantConfig> {
  const scope = await getRestaurantScope(slug);
  const restaurant = await prisma.restaurant.findUnique({ where: { id: scope.restaurantId } });
  if (!restaurant) {
    return { restaurant: defaultRestaurant, categories: defaultCategories };
  }
  const [categoryRows, settings, keys] = await Promise.all([
    prisma.restaurantCategory.findMany({ where: { restaurant_id: scope.restaurantId }, orderBy: { sort_order: "asc" } }),
    prisma.restaurantSettings.findFirst({ where: legacyRestaurantWhere(scope.restaurantId, scope.includeLegacy), orderBy: { created_at: "asc" } }),
    prisma.restaurantTableKey.findMany({ where: { restaurant_id: scope.restaurantId }, orderBy: { table_no: "asc" } })
  ]);
  const tableCount = settings?.total_tables ?? defaultSettings.total_tables;
  const tables = keys.length ? keys.map((row) => row.table_no) : Array.from({ length: tableCount }, (_, index) => String(index + 1));
  const categories = categoryRows.length
    ? categoryRows.map((row) => ({ id: row.category_id, label: row.label, image: imageUrl(row.image_url), dark: row.dark || undefined }))
    : defaultCategories;
  return { restaurant: toRestaurantPublic(restaurant, tables, categories), categories };
}

export async function listRestaurantChoices(): Promise<Array<Pick<RestaurantPublic, "slug" | "name" | "logo" | "logoAlt">>> {
  await ensureDefaultRestaurant();
  const rows = await prisma.restaurant.findMany({
    orderBy: [{ is_default: "desc" }, { name: "asc" }],
    select: {
      slug: true,
      name: true,
      logo: true,
      logo_alt: true
    }
  });
  return rows.map((row) => ({
    slug: row.slug,
    name: row.name,
    logo: imageUrl(row.logo),
    logoAlt: row.logo_alt
  }));
}

export async function listRestaurantSlugs(): Promise<string[]> {
  await ensureDefaultRestaurant();
  const rows = await prisma.restaurant.findMany({
    orderBy: { slug: "asc" },
    select: { slug: true }
  });
  return rows.map((row) => row.slug);
}

export async function updateRestaurantProfile(data: {
  name?: string;
  logo?: string;
  logoAlt?: string;
  heroVideo?: string;
  phone?: string;
  landingHeading?: string;
  metaDescription?: string;
  orderingEnabled?: boolean;
  secureOrdering?: boolean;
  tableTokenDurationMinutes?: number;
  hero?: RestaurantPublic["hero"];
}, slug?: string | null): Promise<RestaurantConfig> {
  const scope = await getRestaurantScope(slug);
  await prisma.restaurant.update({
    where: { id: scope.restaurantId },
    data: {
      ...(data.name !== undefined ? { name: data.name.trim() } : {}),
      ...(data.logo !== undefined ? { logo: data.logo.trim() } : {}),
      ...(data.logoAlt !== undefined ? { logo_alt: data.logoAlt.trim() } : {}),
      ...(data.heroVideo !== undefined ? { hero_video: data.heroVideo.trim() } : {}),
      ...(data.phone !== undefined ? { phone: data.phone.trim() } : {}),
      ...(data.landingHeading !== undefined ? { landing_heading: data.landingHeading.trim() } : {}),
      ...(data.metaDescription !== undefined ? { meta_description: data.metaDescription.trim() } : {}),
      ...(data.orderingEnabled !== undefined ? { ordering_enabled: data.orderingEnabled } : {}),
      ...(data.secureOrdering !== undefined ? { secure_ordering: data.secureOrdering } : {}),
      ...(data.tableTokenDurationMinutes !== undefined ? { table_token_duration_minutes: Math.max(5, Math.min(1440, Math.round(data.tableTokenDurationMinutes))) } : {}),
      ...(data.hero !== undefined ? { hero_config: data.hero as unknown as Prisma.InputJsonValue } : {})
    }
  });
  publish({ type: "restaurant" });
  return getRestaurantConfig(scope.slug);
}

export async function getTableSecret(table_no: string, slug?: string | null): Promise<string | null> {
  const scope = await getRestaurantScope(slug);
  const row = await prisma.restaurantTableKey.findUnique({
    where: { restaurant_id_table_no: { restaurant_id: scope.restaurantId, table_no } }
  });
  if (row) return row.secret_key;
  return scope.includeLegacy ? defaultTableKeys[table_no] ?? null : null;
}

export async function listTableKeys(slug?: string | null): Promise<Record<string, string>> {
  const scope = await getRestaurantScope(slug);
  const rows = await prisma.restaurantTableKey.findMany({ where: { restaurant_id: scope.restaurantId }, orderBy: { table_no: "asc" } });
  return Object.fromEntries(rows.map((row) => [row.table_no, row.secret_key]));
}

export async function updateTableKeys(keys: Record<string, string>, slug?: string | null): Promise<Record<string, string>> {
  const scope = await getRestaurantScope(slug);
  await prisma.$transaction(Object.entries(keys).map(([table_no, secret_key]) => prisma.restaurantTableKey.upsert({
    where: { restaurant_id_table_no: { restaurant_id: scope.restaurantId, table_no } },
    create: { id: id(), restaurant_id: scope.restaurantId, table_no, secret_key: secret_key.trim() },
    update: { secret_key: secret_key.trim() }
  })));
  publish({ type: "settings" });
  return listTableKeys(scope.slug);
}

export function subscribe(listener: (event: EventPayload) => void) {
  emitter.on("change", listener);
  return () => emitter.off("change", listener);
}

function publish(event: EventPayload) {
  emitter.emit("change", event);
  if (event.type === "orders" && event.restaurantSlug && event.order) void sendExpoOrderNotification(event.restaurantSlug, event.order);
}

async function sendExpoOrderNotification(restaurantSlug: string, order: Order) {
  try {
    const restaurant = await prisma.restaurant.findUnique({ where: { slug: restaurantSlug }, select: { id: true } });
    if (!restaurant) return;
    const subscriptions = await prisma.pushSubscription.findMany({ where: { restaurant_id: restaurant.id } });
    const messages = subscriptions
      .filter((subscription) => (subscription.keys as { type?: string }).type === "expo")
      .map((subscription) => ({ to: subscription.endpoint, sound: "default", title: "Yeni sipariş", body: `Masa ${order.table_no} · ${order.items.reduce((sum, item) => sum + item.qty, 0)} ürün`, data: { orderId: order.id } }));
    if (!messages.length) return;
    await fetch("https://exp.host/--/api/v2/push/send", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(messages) });
  } catch {
    // Notifications must never make a successful order mutation fail.
  }
}

function id() {
  return randomUUID();
}

function orderTotal(items: OrderItem[]) {
  return Number(items.reduce((sum, item) => sum + (item.flag ? 0 : Number(item.price) * Number(item.qty)), 0).toFixed(2));
}

function sameOrderItem(left: OrderItem, right: OrderItem) {
  return left.productId === right.productId && left.name === right.name && Number(left.price) === Number(right.price) && (left.flag ?? null) === (right.flag ?? null);
}

function mergeOrderItems(existing: OrderItem[], additions: OrderItem[]) {
  const merged = existing.map((item) => ({ ...item }));
  for (const addition of additions) {
    const current = merged.find((item) => sameOrderItem(item, addition));
    if (current) current.qty += addition.qty;
    else merged.push({ ...addition, id: addition.id || id() });
  }
  return merged;
}

function mergePendingOrderItems(existing: OrderItem[], changes: OrderItem[]) {
  const merged = existing.map((item) => ({ ...item }));
  for (const change of changes) {
    const current = merged.find((item) => sameOrderItem(item, change));
    if (current) {
      current.qty += change.qty;
      if (current.qty === 0) merged.splice(merged.indexOf(current), 1);
    } else if (change.qty !== 0) {
      merged.push({ ...change, id: change.id || id() });
    }
  }
  return merged;
}

function applyPendingOrderItems(items: OrderItem[], changes: OrderItem[]) {
  const applied = items.map((item) => ({ ...item }));
  for (const change of changes) {
    const current = applied.find((item) => sameOrderItem(item, change));
    if (current) {
      current.qty += change.qty;
      if (current.qty <= 0) applied.splice(applied.indexOf(current), 1);
    } else if (change.qty > 0) {
      applied.push({ ...change, id: change.id || id() });
    }
  }
  return applied;
}

const confirmedOrderStatuses: OrderStatus[] = ["approved", "ready", "served"];

// Convert from Prisma Json to TS objects
function mapOrder(row: any): Order {
  return {
    id: row.id,
    table_no: row.table_no,
    order_type: (row.order_type ?? "primary") as OrderType,
    parent_order_id: row.parent_order_id ?? null,
    items: mergeOrderItems([], ((row.items as unknown) as OrderItem[]) ?? []),
    pending_additional_items: row.pending_additional_items
      ? mergeOrderItems([], (row.pending_additional_items as unknown) as OrderItem[])
      : null,
    pending_previous_status: row.pending_previous_status as OrderStatus | null,
    status: row.status as OrderStatus,
    total: Number(row.total),
    payments: (row.payments as unknown) as Payment[],
    payment_type: row.payment_type ?? undefined,
    note: row.note ?? undefined,
    created_at: row.created_at.toISOString(),
    updated_at: row.updated_at.toISOString()
  };
}

export async function listOrders(options: { active?: boolean; table_no?: string; startIso?: string; endIso?: string; station?: "kitchen" | "bar"; restaurantSlug?: string | null } = {}): Promise<Order[]> {
  const scope = await getRestaurantScope(options.restaurantSlug);
  const where: Prisma.OrderWhereInput = legacyRestaurantWhere(scope.restaurantId, scope.includeLegacy);
  if (options.active) {
    where.status = { in: ["new", "approved", "ready", "served", "paid"] };
  }
  if (options.table_no) {
    where.table_no = options.table_no;
  }
  if (options.startIso || options.endIso) {
    where.created_at = {};
    if (options.startIso) (where.created_at as Prisma.DateTimeFilter).gte = new Date(options.startIso);
    if (options.endIso) (where.created_at as Prisma.DateTimeFilter).lte = new Date(options.endIso);
  }

  const rows = await prisma.order.findMany({
    where,
    orderBy: [{ status: 'asc' }, { created_at: 'desc' }]
  });

  let orders = rows.map(mapOrder);

  if (options.station) {
    orders = orders.map((order) => {
      const filtered = order.items.filter((item) => item.station === options.station);
      const pending = order.pending_additional_items?.filter((item) => item.station === options.station) ?? null;
      if (filtered.length === 0 && !pending?.length) return null;
      return { ...order, items: filtered, pending_additional_items: pending?.length ? pending : null };
    }).filter((o): o is Order => o !== null);
  }

  return orders;
}

export async function createOrder(payload: { table_no: string; items: OrderItem[]; note?: string; restaurantSlug?: string | null }): Promise<Order> {
  const scope = await getRestaurantScope(payload.restaurantSlug);
  const items = payload.items.map(item => ({ ...item, id: item.id || id() }));

  return await withTransaction(async (tx) => {
    const existing = await tx.order.findFirst({
      where: { ...legacyRestaurantWhere(scope.restaurantId, scope.includeLegacy), table_no: payload.table_no, status: { in: ["new", ...confirmedOrderStatuses] } },
      orderBy: { created_at: "desc" }
    });

    let order;
    let action_type = "Yeni Sipariş";
    if (!existing) {
      order = await tx.order.create({
        data: {
          id: id(),
          restaurant_id: scope.restaurantId,
          table_no: payload.table_no,
          items: (items as unknown) as Prisma.InputJsonValue,
          total: orderTotal(items),
          note: payload.note,
          status: "new"
        }
      });
    } else if (existing.status === "new") {
      const combined = mergeOrderItems((existing.items as unknown as OrderItem[]) ?? [], items);
      order = await tx.order.update({
        where: { id: existing.id },
        data: {
          items: (combined as unknown) as Prisma.InputJsonValue,
          total: orderTotal(combined),
          ...(payload.note !== undefined ? { note: payload.note || null } : {})
        }
      });
      action_type = "Siparişe Ek";
    } else {
      order = await tx.order.create({
        data: {
          id: id(),
          restaurant_id: scope.restaurantId,
          table_no: payload.table_no,
          order_type: "additional",
          parent_order_id: existing.id,
          items: (items as unknown) as Prisma.InputJsonValue,
          total: orderTotal(items),
          note: payload.note,
          status: "new"
        }
      });
      action_type = "Ek Sipariş Bekliyor";
    }

    const mapped = mapOrder(order);
    await tx.operationLog.create({
      data: {
        id: id(),
        restaurant_id: scope.restaurantId,
        action_type,
        table_no: payload.table_no,
        amount: orderTotal(items)
      }
    });
    publish({ type: "orders", restaurantSlug: scope.slug, order: mapped });
    publish({ type: "logs" });
    return mapped;
  });
}

export async function addOrderItemsForTable(payload: { table_no: string; items: OrderItem[]; restaurantSlug?: string | null; staffName?: string | null }): Promise<Order> {
  const scope = await getRestaurantScope(payload.restaurantSlug);
  return await withTransaction(async (tx) => {
    const existing = await tx.order.findFirst({
      where: { ...legacyRestaurantWhere(scope.restaurantId, scope.includeLegacy), table_no: payload.table_no, status: { in: ["new", "approved", "ready", "served"] } },
      orderBy: { created_at: 'desc' }
    });

    if (!existing) {
      // Create new
      const items = mergeOrderItems([], payload.items);
      const order = await tx.order.create({
        data: {
          id: id(),
          restaurant_id: scope.restaurantId,
          table_no: payload.table_no,
          items: (items as unknown) as Prisma.InputJsonValue,
          total: orderTotal(items),
          status: "new"
        }
      });
      const mapped = mapOrder(order);
      
      await tx.operationLog.create({
        data: {
          id: id(),
          restaurant_id: scope.restaurantId,
          action_type: "Yeni Sipariş",
          table_no: payload.table_no,
          amount: mapped.total,
          staff_name: payload.staffName ?? null
        }
      });
      publish({ type: "logs" });
      publish({ type: "orders", restaurantSlug: scope.slug, order: mapped });
      return mapped;
    }

    const items = (existing.items as unknown as OrderItem[]) || [];
    const newItems = payload.items.map((item) => ({ ...item, id: item.id || id() }));
    const isConfirmed = confirmedOrderStatuses.includes(existing.status as OrderStatus);
    const combined = mergeOrderItems(items, newItems);

    const updated = isConfirmed
      ? await tx.order.create({
        data: {
          id: id(),
          restaurant_id: scope.restaurantId,
          table_no: payload.table_no,
          order_type: "additional",
          parent_order_id: existing.id,
          items: (newItems as unknown) as Prisma.InputJsonValue,
          total: orderTotal(newItems),
          status: "new"
        }
      })
      : await tx.order.update({
        where: { id: existing.id },
        data: { items: (combined as unknown) as Prisma.InputJsonValue, total: orderTotal(combined) }
      });

    await tx.operationLog.create({
      data: {
        id: id(),
        restaurant_id: existing.restaurant_id ?? scope.restaurantId,
        action_type: isConfirmed ? "Ek Sipariş Bekliyor" : "Siparişe Ek",
        table_no: existing.table_no,
        amount: orderTotal(newItems),
        staff_name: payload.staffName ?? null
      }
    });
    
    publish({ type: "logs" });
    const mapped = mapOrder(updated);
    publish({ type: "orders", restaurantSlug: scope.slug, order: mapped });
    return mapped;
  });
}

export async function updateOrderStatus(orderId: string, status: OrderStatus, staffName?: string | null, restaurantSlug?: string | null): Promise<Order> {
  const scope = restaurantSlug ? await getRestaurantScope(restaurantSlug) : null;
  const mapped = await withTransaction(async (tx) => {
    const existing = await tx.order.findFirst({ where: { id: orderId, ...(scope ? { restaurant_id: scope.restaurantId } : {}) } });
    if (!existing) throw new Error("Sipariş bulunamadı");

    let data: Prisma.OrderUpdateInput = { status };
    let action_type = existing.order_type === "additional" ? "Ek Sipariş Onaylandı" : "Sipariş Onaylandı";

    if (status === "approved" && existing.pending_additional_items) {
      const items = (existing.items as unknown as OrderItem[]);
      const pending = (existing.pending_additional_items as unknown as OrderItem[]);
      const combined = applyPendingOrderItems(items, pending);
      const hasPositiveChange = pending.some((item) => item.qty > 0);
      const preserveReadyState = (existing.status === "ready" || existing.status === "served") && !hasPositiveChange;
      data.items = (combined as unknown) as Prisma.InputJsonValue;
      data.total = orderTotal(combined);
      data.pending_additional_items = Prisma.DbNull;
      data.pending_previous_status = null;
      data.status = combined.length ? (preserveReadyState ? existing.status : status) : "cancelled";
      action_type = "Siparişe Ek Onaylandı";
    } else if (status === "served") {
      action_type = "Sipariş Teslim Edildi";
    } else if (status === "completed") {
      action_type = "Masa Kapatıldı";
    } else if (status === "cancelled") {
      action_type = "Sipariş İptal";
    }

    const updated = await tx.order.update({
      where: { id: orderId },
      data
    });

    await tx.operationLog.create({
      data: {
        id: id(),
        restaurant_id: updated.restaurant_id,
        action_type,
        table_no: updated.table_no,
        staff_name: staffName ?? null
      }
    });

    return mapOrder(updated);
  });
  publish({ type: "logs" });
  publish({ type: "orders", restaurantSlug: scope?.slug, order: mapped });
  return mapped;
}

export async function recordPayment(orderId: string, type: PaymentType, amount: number, staffName?: string | null, restaurantSlug?: string | null): Promise<Order> {
  const scope = restaurantSlug ? await getRestaurantScope(restaurantSlug) : null;
  return await withTransaction(async (tx) => {
    const existing = await tx.order.findFirst({ where: { id: orderId, ...(scope ? { restaurant_id: scope.restaurantId } : {}) } });
    if (!existing) throw new Error("Sipariş bulunamadı");

    const newPayment: Payment = { type, amount, at: new Date().toISOString(), staff_name: staffName ?? null };
    const payments = (existing.payments as unknown as Payment[]) || [];
    const newPayments = [...payments, newPayment];
    
    const paidTotal = newPayments.reduce((sum, p) => sum + Number(p.amount), 0);
    const orderTot = Number(existing.total);
    const status = paidTotal >= orderTot ? "paid" : existing.status;

    const updated = await tx.order.update({
      where: { id: orderId },
      data: {
        payments: (newPayments as unknown) as Prisma.InputJsonValue,
        status,
        payment_type: newPayments.length === 1 ? type : "mixed"
      }
    });

    await tx.operationLog.create({
      data: {
        id: id(),
        restaurant_id: updated.restaurant_id,
        action_type: "Ödeme Alındı",
        table_no: updated.table_no,
        amount,
        staff_name: staffName ?? null
      }
    });

    publish({ type: "logs" });
    const mapped = mapOrder(updated);
    publish({ type: "orders", restaurantSlug: scope?.slug, order: mapped });
    return mapped;
  });
}

export async function reverseLastPayment(orderId: string, staffName?: string | null, restaurantSlug?: string | null): Promise<Order> {
  const scope = restaurantSlug ? await getRestaurantScope(restaurantSlug) : null;
  return await withTransaction(async (tx) => {
    const existing = await tx.order.findFirst({ where: { id: orderId, ...(scope ? { restaurant_id: scope.restaurantId } : {}) } });
    if (!existing) throw new Error("Sipariş bulunamadı");

    const payments = (existing.payments as unknown as Payment[]) || [];
    if (payments.length === 0) throw new Error("İptal edilecek ödeme yok");

    const removed = payments.pop()!;
    const payment_type = payments.length === 1 ? payments[0].type : payments.length > 1 ? "mixed" : null;
    
    const updated = await tx.order.update({
      where: { id: orderId },
      data: {
        payments: (payments as unknown) as Prisma.InputJsonValue,
        status: existing.status === "paid" ? "served" : existing.status,
        payment_type
      }
    });

    await tx.operationLog.create({
      data: {
        id: id(),
        restaurant_id: updated.restaurant_id,
        action_type: "Ödeme İptal Edildi",
        table_no: updated.table_no,
        amount: removed.amount,
        staff_name: staffName ?? null
      }
    });

    publish({ type: "logs" });
    const mapped = mapOrder(updated);
    publish({ type: "orders", restaurantSlug: scope?.slug, order: mapped });
    return mapped;
  });
}

export async function mutateOrderItem(orderId: string, itemId: string, action: "inc" | "dec" | "delete" | "flag", flag?: ItemFlag | null, staffName?: string | null, restaurantSlug?: string | null): Promise<Order> {
  const scope = restaurantSlug ? await getRestaurantScope(restaurantSlug) : null;
  return await withTransaction(async (tx) => {
    const existing = await tx.order.findFirst({ where: { id: orderId, ...(scope ? { restaurant_id: scope.restaurantId } : {}) } });
    if (!existing) throw new Error("Sipariş bulunamadı");

    let items = (existing.items as unknown as OrderItem[]);
    const idx = items.findIndex((i) => i.id === itemId);
    if (idx === -1) throw new Error("Ürün bulunamadı");

    const item = { ...items[idx] };
    let action_type = "";

    if (confirmedOrderStatuses.includes(existing.status as OrderStatus) && action !== "flag") {
      const delta = action === "inc" ? 1 : action === "dec" ? -1 : -item.qty;
      const additional = await tx.order.findFirst({
        where: { parent_order_id: existing.id, order_type: "additional", status: "new" },
        orderBy: { created_at: "desc" }
      });
      const changes = mergePendingOrderItems((additional?.items as unknown as OrderItem[]) ?? [], [{ ...item, id: id(), qty: delta }]);
      const updated = additional
        ? await tx.order.update({
          where: { id: additional.id },
          data: { items: (changes as unknown) as Prisma.InputJsonValue, total: orderTotal(changes), status: changes.length ? "new" : "cancelled" }
        })
        : await tx.order.create({
          data: {
            id: id(),
            restaurant_id: existing.restaurant_id,
            table_no: existing.table_no,
            order_type: "additional",
            parent_order_id: existing.id,
            items: (changes as unknown) as Prisma.InputJsonValue,
            total: orderTotal(changes),
            status: "new"
          }
        });
      await tx.operationLog.create({
        data: {
          id: id(),
          restaurant_id: updated.restaurant_id,
          action_type: action === "inc" ? "Ek Sipariş Artırıldı" : action === "dec" ? "Ek Sipariş Azaltıldı" : "Ek Sipariş Silindi",
          table_no: updated.table_no,
          amount: null,
          staff_name: staffName ?? null,
          meta: { item_id: itemId, delta }
        }
      });
      publish({ type: "logs" });
      const mapped = mapOrder(updated);
      publish({ type: "orders", restaurantSlug: scope?.slug, order: mapped });
      return mapped;
    }

    if (action === "inc") {
      item.qty += 1;
      action_type = "Ürün Artırıldı";
    } else if (action === "dec") {
      if (item.qty > 1) item.qty -= 1;
      else items.splice(idx, 1);
      action_type = "Ürün Azaltıldı";
    } else if (action === "delete") {
      items.splice(idx, 1);
      action_type = "Ürün Silindi";
    } else if (action === "flag") {
      item.flag = flag || undefined;
      action_type = "Ürün İşaretlendi";
    }

    if (action !== "delete" && !(action === "dec" && item.qty < 1)) {
      items[idx] = item;
    }

    const newTotal = orderTotal(items);

    const updated = await tx.order.update({
      where: { id: orderId },
      data: {
        items: (items as unknown) as Prisma.InputJsonValue,
        total: newTotal,
        status: items.length === 0 ? "cancelled" : existing.status
      }
    });

    await tx.operationLog.create({
      data: {
        id: id(),
        restaurant_id: updated.restaurant_id,
        action_type,
        table_no: updated.table_no,
        amount: action === "flag" && flag === "ikram" ? Number(item.price) * item.qty : null,
        staff_name: staffName ?? null
      }
    });

    publish({ type: "logs" });
    const mapped = mapOrder(updated);
    publish({ type: "orders", restaurantSlug: scope?.slug, order: mapped });
    return mapped;
  });
}

export async function cancelPendingOrderChanges(orderId: string, staffName?: string | null, restaurantSlug?: string | null): Promise<Order> {
  const scope = restaurantSlug ? await getRestaurantScope(restaurantSlug) : null;
  return await withTransaction(async (tx) => {
    const existing = await tx.order.findFirst({ where: { id: orderId, ...(scope ? { restaurant_id: scope.restaurantId } : {}) } });
    if (!existing) throw new Error("Sipariş bulunamadı");
    const updated = await tx.order.update({
      where: { id: orderId },
      data: {
        pending_additional_items: Prisma.DbNull,
        pending_previous_status: null,
        status: existing.pending_previous_status ?? existing.status
      }
    });
    await tx.operationLog.create({
      data: {
        id: id(),
        restaurant_id: updated.restaurant_id,
        action_type: "Ek Sipariş İptal Edildi",
        table_no: updated.table_no,
        staff_name: staffName ?? null
      }
    });
    publish({ type: "logs" });
    const mapped = mapOrder(updated);
    publish({ type: "orders", restaurantSlug: scope?.slug, order: mapped });
    return mapped;
  });
}

// Product Management
function mapProduct(row: any): Product {
  const availability = row.availability ? {
    id: row.availability.id,
    product_key: row.availability.product_key,
    disabled: row.availability.disabled,
    disabled_mode: row.availability.disabled_mode as AvailabilityMode,
    disabled_until: row.availability.disabled_until?.toISOString() ?? null,
    stock_state: row.availability.stock_state as StockState | null,
    updated_at: row.availability.updated_at.toISOString()
  } : null;

  return {
    id: row.id,
    name: row.name,
    category: row.category,
    description: row.description,
    price: Number(row.price),
    image: imageUrl(row.image_url),
    station: row.station as any,
    subcategory: row.subcategory ?? undefined,
    nutrition: {
      calories: row.calories ?? 0,
      protein: Number(row.protein ?? 0),
      fat: Number(row.fat ?? 0),
      carbohydrates: Number(row.carbohydrates ?? 0),
      fiber: Number(row.fiber ?? 0)
    },
    options: row.options ? (row.options as any) : undefined,
    stockState: (row.stock_state ?? availability?.stock_state) as StockState | null,
    availability
  };
}

export async function listProducts(restaurantSlug?: string | null): Promise<Product[]> {
  const scope = await getRestaurantScope(restaurantSlug);
  const products = await prisma.product.findMany({ where: legacyRestaurantWhere(scope.restaurantId, scope.includeLegacy) });
  const availabilities = await prisma.productAvailability.findMany({ where: legacyRestaurantWhere(scope.restaurantId, scope.includeLegacy) });
  
  return products.map(p => {
    const key = productKey(p.name);
    const av = availabilities.find(a => a.product_key === key);
    return mapProduct({ ...p, availability: av });
  });
}

export async function updateProductStation(productId: string, station: Product["station"], restaurantSlug?: string | null): Promise<Product> {
  const scope = await getRestaurantScope(restaurantSlug);
  const p = await prisma.product.update({
    where: { id: productId },
    data: { station, restaurant_id: scope.restaurantId }
  });
  publish({ type: "products" });
  const availabilities = await prisma.productAvailability.findMany({ where: legacyRestaurantWhere(scope.restaurantId, scope.includeLegacy) });
  const av = availabilities.find(a => a.product_key === productKey(p.name));
  return mapProduct({ ...p, availability: av });
}

export async function upsertProduct(data: Product, restaurantSlug?: string | null): Promise<Product> {
  const scope = await getRestaurantScope(restaurantSlug);
  const p = await prisma.product.upsert({
    where: { id: data.id },
    create: {
      id: data.id,
      restaurant_id: scope.restaurantId,
      name: data.name,
      category: data.category,
      description: data.description,
      price: data.price,
      image_url: data.image,
      station: data.station,
      subcategory: data.subcategory,
      calories: data.nutrition.calories,
      protein: data.nutrition.protein,
      fat: data.nutrition.fat,
      carbohydrates: data.nutrition.carbohydrates,
      fiber: data.nutrition.fiber,
      options: (data.options as unknown) as Prisma.InputJsonValue,
      stock_state: data.stockState
    },
    update: {
      name: data.name,
      restaurant_id: scope.restaurantId,
      category: data.category,
      description: data.description,
      price: data.price,
      image_url: data.image,
      station: data.station,
      subcategory: data.subcategory,
      calories: data.nutrition.calories,
      protein: data.nutrition.protein,
      fat: data.nutrition.fat,
      carbohydrates: data.nutrition.carbohydrates,
      fiber: data.nutrition.fiber,
      options: (data.options as unknown) as Prisma.InputJsonValue,
      stock_state: data.stockState
    }
  });
  publish({ type: "products" });
  const availabilities = await prisma.productAvailability.findMany({ where: legacyRestaurantWhere(scope.restaurantId, scope.includeLegacy) });
  const av = availabilities.find(a => a.product_key === productKey(p.name));
  return mapProduct({ ...p, availability: av });
}

export async function deleteProduct(productId: string, restaurantSlug?: string | null) {
  const scope = await getRestaurantScope(restaurantSlug);
  const p = await prisma.product.delete({ where: { id: productId, restaurant_id: scope.restaurantId } });
  publish({ type: "products" });
  return p;
}

// Availability
export async function listProductAvailability(restaurantSlug?: string | null): Promise<ProductAvailability[]> {
  const scope = await getRestaurantScope(restaurantSlug);
  const rows = await prisma.productAvailability.findMany({ where: legacyRestaurantWhere(scope.restaurantId, scope.includeLegacy) });
  return rows.map(r => ({
    id: r.id,
    product_key: r.product_key,
    disabled: r.disabled,
    disabled_mode: r.disabled_mode as AvailabilityMode,
    disabled_until: r.disabled_until?.toISOString() ?? null,
    stock_state: r.stock_state as StockState | null,
    updated_at: r.updated_at.toISOString()
  }));
}

export async function upsertProductAvailability(product_key: string, data: { disabled: boolean; disabled_mode: AvailabilityMode; disabled_until: string | null; stock_state: StockState | null }, restaurantSlug?: string | null, staffName?: string | null): Promise<ProductAvailability> {
  const scope = await getRestaurantScope(restaurantSlug);
  const av = await prisma.productAvailability.upsert({
    where: { restaurant_id_product_key: { restaurant_id: scope.restaurantId, product_key } },
    create: {
      id: id(),
      restaurant_id: scope.restaurantId,
      product_key,
      disabled: data.disabled,
      disabled_mode: data.disabled_mode,
      disabled_until: data.disabled_until ? new Date(data.disabled_until) : null,
      stock_state: data.stock_state
    },
    update: {
      disabled: data.disabled,
      disabled_mode: data.disabled_mode,
      disabled_until: data.disabled_until ? new Date(data.disabled_until) : null,
      stock_state: data.stock_state
    }
  });
  await prisma.operationLog.create({
    data: {
      id: id(),
      restaurant_id: scope.restaurantId,
      action_type: "Stok güncellendi",
      staff_name: staffName ?? null,
      meta: { product_key, stock_state: data.stock_state, disabled: data.disabled }
    }
  });
  publish({ type: "availability" });
  publish({ type: "products" });
  return {
    ...av,
    disabled_mode: av.disabled_mode as AvailabilityMode,
    disabled_until: av.disabled_until?.toISOString() ?? null,
    stock_state: av.stock_state as StockState | null,
    updated_at: av.updated_at.toISOString()
  };
}

export async function patchProductAvailability(product_key: string, data: { disabled?: boolean; disabled_mode?: AvailabilityMode; disabled_until?: string | null; stock_state?: StockState | null }, restaurantSlug?: string | null, staffName?: string | null): Promise<ProductAvailability> {
  const scope = await getRestaurantScope(restaurantSlug);
  const existing = await prisma.productAvailability.findFirst({ where: { ...legacyRestaurantWhere(scope.restaurantId, scope.includeLegacy), product_key } });
  return upsertProductAvailability(product_key, {
    disabled: data.disabled ?? existing?.disabled ?? false,
    disabled_mode: data.disabled_mode ?? (existing?.disabled_mode as AvailabilityMode) ?? null,
    disabled_until: data.disabled_until !== undefined ? data.disabled_until : existing?.disabled_until?.toISOString() ?? null,
    stock_state: data.stock_state !== undefined ? data.stock_state : (existing?.stock_state as StockState | null) ?? null
  }, scope.slug, staffName);
}

export async function clearProductAvailability(product_key: string, restaurantSlug?: string | null, staffName?: string | null): Promise<void> {
  const scope = await getRestaurantScope(restaurantSlug);
  try {
    await prisma.productAvailability.deleteMany({ where: { ...legacyRestaurantWhere(scope.restaurantId, scope.includeLegacy), product_key } });
  } catch {}
  await prisma.operationLog.create({
    data: {
      id: id(),
      restaurant_id: scope.restaurantId,
      action_type: "Ürün kullanılabilirliği sıfırlandı",
      staff_name: staffName ?? null,
      meta: { product_key }
    }
  });
  publish({ type: "availability" });
  publish({ type: "products" });
}

function mapStockItem(row: any): StockItem {
  return {
    id: row.id,
    name: row.name,
    category: row.category ?? "Genel",
    unit: row.unit,
    quantity: Number(row.quantity),
    order_quantity: Number(row.order_quantity ?? 0),
    minimum_quantity: Number(row.minimum_quantity),
    created_at: row.created_at.toISOString(),
    updated_at: row.updated_at.toISOString()
  };
}

function mapStockCategory(row: any): StockCategory {
  return { id: row.id, name: row.name, created_at: row.created_at.toISOString() };
}

export async function listStockCategories(restaurantSlug?: string | null): Promise<StockCategory[]> {
  const scope = await getRestaurantScope(restaurantSlug);
  const rows = await prisma.stockCategory.findMany({ where: { restaurant_id: scope.restaurantId }, orderBy: { name: "asc" } });
  return rows.map(mapStockCategory);
}

export async function createStockCategory(name: string, restaurantSlug?: string | null): Promise<StockCategory> {
  const scope = await getRestaurantScope(restaurantSlug);
  const normalized = name.trim();
  if (!normalized) throw new Error("Stok kategori adı gerekli.");
  const row = await prisma.stockCategory.upsert({
    where: { restaurant_id_name: { restaurant_id: scope.restaurantId, name: normalized } },
    create: { id: id(), restaurant_id: scope.restaurantId, name: normalized },
    update: {}
  });
  publish({ type: "stock" });
  return mapStockCategory(row);
}

export async function listStockItems(restaurantSlug?: string | null): Promise<StockItem[]> {
  const scope = await getRestaurantScope(restaurantSlug);
  const rows = await prisma.stockItem.findMany({
    where: { restaurant_id: scope.restaurantId },
    orderBy: { name: "asc" }
  });
  return rows.map(mapStockItem);
}

export async function upsertStockItem(data: { id?: string; name: string; category?: string; unit: string; quantity: number; order_quantity: number; minimum_quantity: number; restaurantSlug?: string | null }, staffName?: string | null): Promise<StockItem> {
  const scope = await getRestaurantScope(data.restaurantSlug);
  const name = data.name.trim();
  const category = data.category?.trim() || "Genel";
  const unit = data.unit.trim() || "adet";
  if (!name) throw new Error("Malzeme adı gerekli.");
  await prisma.stockCategory.upsert({
    where: { restaurant_id_name: { restaurant_id: scope.restaurantId, name: category } },
    create: { id: id(), restaurant_id: scope.restaurantId, name: category },
    update: {}
  });
  const item = data.id
    ? await prisma.stockItem.update({
      where: { id: data.id },
      data: { name, category, unit, quantity: data.quantity, order_quantity: data.order_quantity, minimum_quantity: data.minimum_quantity, restaurant_id: scope.restaurantId }
    })
    : await prisma.stockItem.upsert({
      where: { restaurant_id_name: { restaurant_id: scope.restaurantId, name } },
      create: { id: id(), restaurant_id: scope.restaurantId, name, category, unit, quantity: data.quantity, order_quantity: data.order_quantity, minimum_quantity: data.minimum_quantity },
      update: { category, unit, quantity: data.quantity, order_quantity: data.order_quantity, minimum_quantity: data.minimum_quantity }
    });
  await prisma.operationLog.create({
    data: {
      id: id(),
      restaurant_id: scope.restaurantId,
      action_type: "Stok malzemesi güncellendi",
      staff_name: staffName ?? null,
      meta: { stock_item_id: item.id, name, unit, quantity: data.quantity, order_quantity: data.order_quantity, minimum_quantity: data.minimum_quantity }
    }
  });
  publish({ type: "logs" });
  publish({ type: "stock" });
  return mapStockItem(item);
}

export async function deleteStockItem(stockItemId: string, restaurantSlug?: string | null, staffName?: string | null): Promise<void> {
  const scope = await getRestaurantScope(restaurantSlug);
  const item = await prisma.stockItem.delete({ where: { id: stockItemId, restaurant_id: scope.restaurantId } });
  await prisma.operationLog.create({
    data: {
      id: id(),
      restaurant_id: scope.restaurantId,
      action_type: "Stok malzemesi silindi",
      staff_name: staffName ?? null,
      meta: { stock_item_id: item.id, name: item.name }
    }
  });
  publish({ type: "logs" });
  publish({ type: "stock" });
}

// Table Groups
export async function listTableGroups(restaurantSlug?: string | null): Promise<TableGroup[]> {
  const scope = await getRestaurantScope(restaurantSlug);
  const rows = await prisma.tableGroup.findMany({ where: legacyRestaurantWhere(scope.restaurantId, scope.includeLegacy), orderBy: { created_at: 'asc' } });
  return rows.map(r => ({
    id: r.id,
    master_table_no: r.master_table_no,
    member_tables: r.member_tables as string[],
    created_at: r.created_at.toISOString()
  }));
}

function normalizeMembers(memberTables: string[]) {
  const unique = Array.from(new Set(memberTables.map((table) => String(table).trim()).filter(Boolean)));
  return unique.sort((left, right) => {
    const a = Number(left);
    const b = Number(right);
    return Number.isFinite(a) && Number.isFinite(b) ? a - b : left.localeCompare(right, "tr");
  });
}

export async function createTableGroup(memberTables: string[], restaurantSlug?: string | null): Promise<TableGroup> {
  const scope = await getRestaurantScope(restaurantSlug);
  const members = normalizeMembers(memberTables);
  if (members.length < 2) throw new Error("En az iki masa seçilmeli.");
  return await prisma.$transaction(async (tx) => {
    // Delete existing where member overlaps
    // Prisma can't do jsonb_array_elements easily, so we just fetch and filter
    const all = await tx.tableGroup.findMany({ where: legacyRestaurantWhere(scope.restaurantId, scope.includeLegacy) });
    for (const g of all) {
      const gMembers = g.member_tables as string[];
      if (gMembers.some(m => members.includes(m))) {
        await tx.tableGroup.delete({ where: { id: g.id } });
      }
    }

    const group = await tx.tableGroup.create({
      data: {
        id: id(),
        restaurant_id: scope.restaurantId,
        master_table_no: members[0],
        member_tables: members
      }
    });

    await tx.operationLog.create({
      data: {
        id: id(),
        restaurant_id: scope.restaurantId,
        action_type: "Masa Birleştirildi",
        table_no: members.join(" + "),
        meta: { members }
      }
    });

    publish({ type: "table_groups" });
    publish({ type: "logs" });
    return {
      id: group.id,
      master_table_no: group.master_table_no,
      member_tables: group.member_tables as string[],
      created_at: group.created_at.toISOString()
    };
  });
}

export async function deleteTableGroup(groupId: string, restaurantSlug?: string | null): Promise<TableGroup | null> {
  const scope = await getRestaurantScope(restaurantSlug);
  return await prisma.$transaction(async (tx) => {
    try {
      const group = await tx.tableGroup.delete({ where: { id: groupId, restaurant_id: scope.restaurantId } });
      await tx.operationLog.create({
        data: {
          id: id(),
          restaurant_id: group.restaurant_id,
          action_type: "Masa Ayrıldı",
          table_no: (group.member_tables as string[]).join(" + "),
          meta: { members: group.member_tables as any }
        }
      });
      publish({ type: "table_groups" });
      publish({ type: "logs" });
      return {
        id: group.id,
        master_table_no: group.master_table_no,
        member_tables: group.member_tables as string[],
        created_at: group.created_at.toISOString()
      };
    } catch {
      return null;
    }
  });
}

export async function moveTableOrders(payload: { from_table_no: string; to_table_no: string; restaurantSlug?: string | null }): Promise<void> {
  const scope = await getRestaurantScope(payload.restaurantSlug);
  const from = payload.from_table_no.trim();
  const to = payload.to_table_no.trim();
  if (!from || !to || from === to) throw new Error("Geçerli masa seçilmeli.");

  await prisma.$transaction(async (tx) => {
    await tx.order.updateMany({
      where: {
        ...legacyRestaurantWhere(scope.restaurantId, scope.includeLegacy),
        table_no: from,
        status: { in: ["new", "approved", "ready", "served", "paid"] }
      },
      data: {
        restaurant_id: scope.restaurantId,
        table_no: to
      }
    });

    const groups = await tx.tableGroup.findMany({ where: legacyRestaurantWhere(scope.restaurantId, scope.includeLegacy) });
    for (const group of groups) {
      const members = group.member_tables as string[];
      if (!members.includes(from)) continue;
      const nextMembers = normalizeMembers(members.map((member) => (member === from ? to : member)));
      await tx.tableGroup.update({
        where: { id: group.id },
        data: {
          restaurant_id: scope.restaurantId,
          master_table_no: group.master_table_no === from ? nextMembers[0] : group.master_table_no,
          member_tables: nextMembers
        }
      });
    }

    await tx.operationLog.create({
      data: {
        id: id(),
        restaurant_id: scope.restaurantId,
        action_type: "Masa Taşındı",
        table_no: `${from} -> ${to}`,
        meta: { from, to }
      }
    });
  });

  publish({ type: "orders", restaurantSlug: scope.slug });
  publish({ type: "table_groups", restaurantSlug: scope.slug });
  publish({ type: "logs", restaurantSlug: scope.slug });
}

// Push Subs
export async function upsertPushSubscription(data: { endpoint: string; keys: { p256dh?: string; auth?: string; type?: "web" | "expo" }; userAgent?: string | null; restaurantSlug?: string | null }): Promise<PushSubscriptionRecord> {
  const scope = await getRestaurantScope(data.restaurantSlug);
  const sub = await prisma.pushSubscription.upsert({
    where: { endpoint: data.endpoint },
    create: {
      id: id(),
      restaurant_id: scope.restaurantId,
      endpoint: data.endpoint,
      keys: data.keys as any,
      user_agent: data.userAgent
    },
    update: {
      restaurant_id: scope.restaurantId,
      keys: data.keys as any,
      user_agent: data.userAgent
    }
  });
  publish({ type: "push" });
  return {
    id: sub.id,
    endpoint: sub.endpoint,
    keys: sub.keys as any,
    user_agent: sub.user_agent,
    created_at: sub.created_at.toISOString(),
    updated_at: sub.updated_at.toISOString()
  };
}

export async function deletePushSubscription(endpoint: string, restaurantSlug?: string | null): Promise<void> {
  const scope = await getRestaurantScope(restaurantSlug);
  await prisma.pushSubscription.deleteMany({ where: { endpoint, restaurant_id: scope.restaurantId } });
  publish({ type: "push" });
}

// Staff
export async function listStaff(role?: StaffRole, restaurantSlug?: string | null): Promise<StaffMember[]> {
  const scope = await getRestaurantScope(restaurantSlug);
  const rows = await prisma.staff.findMany({
    where: { ...legacyRestaurantWhere(scope.restaurantId, scope.includeLegacy), ...(role ? { role } : {}) },
    orderBy: { created_at: 'asc' }
  });
  return rows.map(r => ({
    id: r.id,
    name: r.name,
    password: r.password,
    role: r.role as StaffRole
  }));
}

export async function addStaff(data: { name: string; password: string; role: StaffRole; restaurantSlug?: string | null }): Promise<StaffMember> {
  const scope = await getRestaurantScope(data.restaurantSlug);
  const staff = await prisma.staff.create({
    data: {
      id: id(),
      restaurant_id: scope.restaurantId,
      name: data.name,
      password: hashPassword(data.password),
      role: data.role
    }
  });
  return { ...staff, role: staff.role as StaffRole };
}

export async function updateStaffPassword(staffId: string, password: string, restaurantSlug?: string | null) {
  const scope = restaurantSlug ? await getRestaurantScope(restaurantSlug) : null;
  const result = await prisma.staff.updateMany({
    where: {
      id: staffId,
      ...(scope ? legacyRestaurantWhere(scope.restaurantId, scope.includeLegacy) : {})
    },
    data: { password: hashPassword(password) }
  });
  if (result.count !== 1) throw new Error("Personel hesabı bulunamadı.");
}

export async function deleteStaff(staffId: string, restaurantSlug?: string | null): Promise<void> {
  const scope = await getRestaurantScope(restaurantSlug);
  await prisma.staff.deleteMany({
    where: { id: staffId, restaurant_id: scope.restaurantId, role: { not: 'admin' } }
  });
}

// Settings
export async function getSettings(restaurantSlug?: string | null): Promise<RestaurantSettings> {
  const scope = await getRestaurantScope(restaurantSlug);
  const settings = await prisma.restaurantSettings.findFirst({ where: legacyRestaurantWhere(scope.restaurantId, scope.includeLegacy), orderBy: { created_at: 'asc' } });
  return {
    id: settings?.id ?? defaultSettings.id,
    total_tables: settings?.total_tables ?? defaultSettings.total_tables
  };
}

export async function updateSettings(total_tables: number, restaurantSlug?: string | null): Promise<RestaurantSettings> {
  const scope = await getRestaurantScope(restaurantSlug);
  const existing = await prisma.restaurantSettings.findFirst({ where: legacyRestaurantWhere(scope.restaurantId, scope.includeLegacy), orderBy: { created_at: 'asc' } });
  let settings;
  if (existing) {
    settings = await prisma.restaurantSettings.update({
      where: { id: existing.id },
      data: { total_tables, restaurant_id: scope.restaurantId }
    });
  } else {
    settings = await prisma.restaurantSettings.create({
      data: { id: id(), restaurant_id: scope.restaurantId, total_tables }
    });
  }
  publish({ type: "settings" });
  return { id: settings.id, total_tables: settings.total_tables };
}

// Logs
export async function listLogs(restaurantSlug?: string | null): Promise<OperationLog[]> {
  const scope = await getRestaurantScope(restaurantSlug);
  const rows = await prisma.operationLog.findMany({
    where: legacyRestaurantWhere(scope.restaurantId, scope.includeLegacy),
    orderBy: { created_at: 'desc' },
    take: 200
  });
  return rows.map(r => ({
    id: r.id,
    action_type: r.action_type,
    table_no: r.table_no,
    amount: r.amount ? Number(r.amount) : null,
    staff_name: r.staff_name,
    meta: r.meta as any,
    created_at: r.created_at.toISOString()
  }));
}

function mapExpense(row: any): Expense {
  return {
    id: row.id,
    day_date: dateOnly(row.day_date),
    category: row.category,
    description: row.description,
    amount: Number(row.amount),
    payment_type: row.payment_type as ExpensePaymentType,
    staff_name: row.staff_name,
    created_at: row.created_at.toISOString(),
    updated_at: row.updated_at.toISOString()
  };
}

function mapExpenseCategory(row: any): ExpenseCategory {
  return { id: row.id, name: row.name, created_at: row.created_at.toISOString() };
}

export async function listExpenseCategories(restaurantSlug?: string | null): Promise<ExpenseCategory[]> {
  const scope = await getRestaurantScope(restaurantSlug);
  const rows = await prisma.expenseCategory.findMany({ where: { restaurant_id: scope.restaurantId }, orderBy: { name: "asc" } });
  return rows.map(mapExpenseCategory);
}

export async function createExpenseCategory(name: string, restaurantSlug?: string | null): Promise<ExpenseCategory> {
  const scope = await getRestaurantScope(restaurantSlug);
  const normalized = name.trim();
  if (!normalized) throw new Error("Harcama kategori adı gerekli.");
  const row = await prisma.expenseCategory.upsert({
    where: { restaurant_id_name: { restaurant_id: scope.restaurantId, name: normalized } },
    create: { id: id(), restaurant_id: scope.restaurantId, name: normalized },
    update: {}
  });
  publish({ type: "expenses" });
  return mapExpenseCategory(row);
}

export async function listExpenses(options: { day_date?: string; startIso?: string; endIso?: string; restaurantSlug?: string | null } = {}): Promise<Expense[]> {
  const scope = await getRestaurantScope(options.restaurantSlug);
  const where: Prisma.ExpenseWhereInput = legacyRestaurantWhere(scope.restaurantId, scope.includeLegacy);
  if (options.day_date) {
    where.day_date = new Date(options.day_date);
  } else if (options.startIso || options.endIso) {
    where.created_at = {};
    if (options.startIso) (where.created_at as Prisma.DateTimeFilter).gte = new Date(options.startIso);
    if (options.endIso) (where.created_at as Prisma.DateTimeFilter).lte = new Date(options.endIso);
  }
  const rows = await prisma.expense.findMany({ where, orderBy: { created_at: "desc" } });
  return rows.map(mapExpense);
}

export async function createExpense(data: { day_date: string; category: string; description?: string; amount: number; payment_type: ExpensePaymentType; staff_name?: string | null; restaurantSlug?: string | null }): Promise<Expense> {
  const scope = await getRestaurantScope(data.restaurantSlug);
  await prisma.expenseCategory.upsert({
    where: { restaurant_id_name: { restaurant_id: scope.restaurantId, name: data.category } },
    create: { id: id(), restaurant_id: scope.restaurantId, name: data.category },
    update: {}
  });
  const expense = await prisma.expense.create({
    data: {
      id: id(),
      restaurant_id: scope.restaurantId,
      day_date: new Date(data.day_date),
      category: data.category,
      description: data.description?.trim() ?? "",
      amount: data.amount,
      payment_type: data.payment_type,
      staff_name: data.staff_name
    }
  });
  await prisma.operationLog.create({
    data: {
      id: id(),
      restaurant_id: scope.restaurantId,
      action_type: "Harcama Eklendi",
      amount: data.amount,
      staff_name: data.staff_name,
      meta: { category: data.category, description: data.description ?? "", payment_type: data.payment_type }
    }
  });
  publish({ type: "expenses" });
  publish({ type: "logs" });
  return mapExpense(expense);
}

export async function updateOrderNote(orderId: string, note: string | null, staffName?: string | null, restaurantSlug?: string | null): Promise<Order> {
  const scope = restaurantSlug ? await getRestaurantScope(restaurantSlug) : null;
  const existing = await prisma.order.findFirst({ where: { id: orderId, ...(scope ? { restaurant_id: scope.restaurantId } : {}) } });
  if (!existing) throw new Error("Sipariş bulunamadı");
  const normalizedNote = note?.trim() || null;
  const updated = await prisma.order.update({
    where: { id: orderId },
    data: { note: normalizedNote }
  });
  await prisma.operationLog.create({
    data: {
      id: id(),
      restaurant_id: updated.restaurant_id,
      action_type: "Sipariş notu güncellendi",
      table_no: updated.table_no,
      staff_name: staffName ?? null,
      meta: { order_id: orderId, note: normalizedNote }
    }
  });
  const mapped = mapOrder(updated);
  publish({ type: "orders", restaurantSlug: scope?.slug, order: mapped });
  publish({ type: "logs", restaurantSlug: scope?.slug });
  return mapped;
}

export async function updateExpense(expenseId: string, data: { category: string; description?: string; amount: number; payment_type: ExpensePaymentType; staff_name?: string | null }, restaurantSlug?: string | null): Promise<Expense> {
  const scope = restaurantSlug ? await getRestaurantScope(restaurantSlug) : null;
  const existing = await prisma.expense.findFirst({ where: { id: expenseId, ...(scope ? { restaurant_id: scope.restaurantId } : {}) } });
  if (!existing) throw new Error("Harcama bulunamadı");
  const expense = await prisma.expense.update({
    where: { id: existing.id },
    data: {
      category: data.category,
      description: data.description?.trim() ?? "",
      amount: data.amount,
      payment_type: data.payment_type,
      staff_name: data.staff_name
    }
  });
  await prisma.operationLog.create({
    data: {
      id: id(),
      restaurant_id: expense.restaurant_id,
      action_type: "Harcama Güncellendi",
      amount: data.amount,
      staff_name: data.staff_name,
      meta: { expense_id: expenseId, category: data.category, payment_type: data.payment_type }
    }
  });
  publish({ type: "expenses" });
  publish({ type: "logs" });
  return mapExpense(expense);
}

export async function deleteExpense(expenseId: string, staffName?: string | null, restaurantSlug?: string | null): Promise<void> {
  const scope = restaurantSlug ? await getRestaurantScope(restaurantSlug) : null;
  const existing = await prisma.expense.findFirst({ where: { id: expenseId, ...(scope ? { restaurant_id: scope.restaurantId } : {}) } });
  if (!existing) return;
  const expense = await prisma.expense.delete({ where: { id: existing.id } });
  await prisma.operationLog.create({
    data: {
      id: id(),
      restaurant_id: expense.restaurant_id,
      action_type: "Harcama Silindi",
      amount: Number(expense.amount),
      staff_name: staffName ?? expense.staff_name,
      meta: { expense_id: expenseId, category: expense.category, payment_type: expense.payment_type }
    }
  });
  publish({ type: "expenses" });
  publish({ type: "logs" });
}

// Closures
export async function closeDay(day_date: string, restaurantSlug?: string | null, staffName?: string | null): Promise<DayClosure> {
  const scope = await getRestaurantScope(restaurantSlug);
  const date = new Date(day_date);
  const existing = await prisma.dayClosure.findFirst({
    where: { ...legacyRestaurantWhere(scope.restaurantId, scope.includeLegacy), day_date: date }
  });
  const closure = existing
    ? await prisma.dayClosure.update({
      where: { id: existing.id },
      data: { restaurant_id: scope.restaurantId, closed_at: new Date() }
    })
    : await prisma.dayClosure.create({
      data: {
      id: id(),
      restaurant_id: scope.restaurantId,
      day_date: date
      }
    });
  await prisma.dailySession.upsert({
    where: { restaurant_id_day_date: { restaurant_id: scope.restaurantId, day_date: date } },
    create: { id: id(), restaurant_id: scope.restaurantId, day_date: date, closed_at: new Date() },
    update: { closed_at: new Date() }
  });
  await prisma.operationLog.create({
    data: {
      id: id(),
      restaurant_id: scope.restaurantId,
      action_type: "Kasa kapatıldı",
      staff_name: staffName ?? null,
      meta: { day_date }
    }
  });
  publish({ type: "logs" });
  return {
    id: closure.id,
    day_date: dateOnly(closure.day_date),
    closed_at: closure.closed_at.toISOString()
  };
}

export async function getDayClosure(day_date: string, restaurantSlug?: string | null): Promise<DayClosure | null> {
  const scope = await getRestaurantScope(restaurantSlug);
  const date = new Date(day_date);
  const closure = await prisma.dayClosure.findFirst({ where: { ...legacyRestaurantWhere(scope.restaurantId, scope.includeLegacy), day_date: date } });
  if (!closure) return null;
  return {
    id: closure.id,
    day_date: dateOnly(closure.day_date),
    closed_at: closure.closed_at.toISOString()
  };
}

export async function reopenDay(day_date: string, restaurantSlug?: string | null, staffName?: string | null): Promise<void> {
  const scope = await getRestaurantScope(restaurantSlug);
  try {
    const date = new Date(day_date);
    await prisma.dayClosure.deleteMany({ where: { ...legacyRestaurantWhere(scope.restaurantId, scope.includeLegacy), day_date: date } });
    await prisma.dailySession.updateMany({ where: { ...legacyRestaurantWhere(scope.restaurantId, scope.includeLegacy), day_date: date }, data: { closed_at: null } });
  } catch {}
  await prisma.operationLog.create({
    data: {
      id: id(),
      restaurant_id: scope.restaurantId,
      action_type: "Kasa yeniden açıldı",
      staff_name: staffName ?? null,
      meta: { day_date }
    }
  });
  publish({ type: "logs" });
}
