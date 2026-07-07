import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import { PrismaClient, Prisma } from "@prisma/client";
import { defaultSettings, defaultStaff, products as defaultProducts } from "./menu-data";
import { categories as defaultCategories } from "./menu-data";
import type {
  AvailabilityMode,
  DayClosure,
  ItemFlag,
  OperationLog,
  Order,
  OrderItem,
  OrderStatus,
  Payment,
  PaymentType,
  Product,
  ProductAvailability,
  PushSubscriptionRecord,
  RestaurantSettings,
  StaffMember,
  StaffRole,
  StockState,
  TableGroup
} from "./types";
import { isAvailabilityDisabled, productKey } from "./utils";

type EventPayload = { type: "orders" | "products" | "settings" | "logs" | "table_groups" | "availability" | "push"; order?: Order };

declare global {
  var __nfcTurkeyEmitter: EventEmitter | undefined;
  var __nfcTurkeyPrisma: PrismaClient | undefined;
}

const emitter = globalThis.__nfcTurkeyEmitter ?? new EventEmitter();
emitter.setMaxListeners(100);
globalThis.__nfcTurkeyEmitter = emitter;

import config from "../prisma.config";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";

const pool = new Pool({ connectionString: config.datasource?.url });
const adapter = new PrismaPg(pool);

export const prisma = globalThis.__nfcTurkeyPrisma ?? new PrismaClient({ adapter });
globalThis.__nfcTurkeyPrisma = prisma;

export function subscribe(listener: (event: EventPayload) => void) {
  emitter.on("change", listener);
  return () => emitter.off("change", listener);
}

function publish(event: EventPayload) {
  emitter.emit("change", event);
}

function id() {
  return randomUUID();
}

function orderTotal(items: OrderItem[]) {
  return Number(items.reduce((sum, item) => sum + (item.flag ? 0 : Number(item.price) * Number(item.qty)), 0).toFixed(2));
}

// Convert from Prisma Json to TS objects
function mapOrder(row: any): Order {
  return {
    id: row.id,
    table_no: row.table_no,
    items: (row.items as unknown) as OrderItem[],
    pending_additional_items: (row.pending_additional_items as unknown) as OrderItem[] | null,
    status: row.status as OrderStatus,
    total: Number(row.total),
    payments: (row.payments as unknown) as Payment[],
    payment_type: row.payment_type ?? undefined,
    note: row.note ?? undefined,
    created_at: row.created_at.toISOString(),
    updated_at: row.updated_at.toISOString()
  };
}

export async function listOrders(options: { active?: boolean; table_no?: string; startIso?: string; endIso?: string; station?: "kitchen" | "bar" } = {}): Promise<Order[]> {
  const where: Prisma.OrderWhereInput = {};
  if (options.active) {
    where.status = { in: ["new", "approved", "served", "paid"] };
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
      if (filtered.length === 0) return null;
      return { ...order, items: filtered };
    }).filter((o): o is Order => o !== null);
  }

  return orders;
}

export async function createOrder(payload: { table_no: string; items: OrderItem[]; note?: string }): Promise<Order> {
  const items = payload.items.map(item => ({ ...item, id: item.id || id() }));
  
  const order = await prisma.order.create({
    data: {
      id: id(),
      table_no: payload.table_no,
      items: (items as unknown) as Prisma.InputJsonValue,
      total: orderTotal(items),
      note: payload.note,
      status: "new"
    }
  });

  const mapped = mapOrder(order);
  publish({ type: "orders", order: mapped });
  
  await prisma.operationLog.create({
    data: {
      id: id(),
      action_type: "Yeni Sipariş",
      table_no: payload.table_no,
      amount: mapped.total
    }
  });
  publish({ type: "logs" });

  return mapped;
}

export async function addOrderItemsForTable(payload: { table_no: string; items: OrderItem[] }): Promise<Order> {
  return await prisma.$transaction(async (tx) => {
    const existing = await tx.order.findFirst({
      where: { table_no: payload.table_no, status: { in: ["new", "approved", "served"] } },
      orderBy: { created_at: 'desc' }
    });

    if (!existing) {
      // Create new
      const items = payload.items.map(item => ({ ...item, id: item.id || id() }));
      const order = await tx.order.create({
        data: {
          id: id(),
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
          action_type: "Yeni Sipariş",
          table_no: payload.table_no,
          amount: mapped.total
        }
      });
      publish({ type: "logs" });
      publish({ type: "orders", order: mapped });
      return mapped;
    }

    // Add to pending
    const newPending = payload.items.map((item) => ({ ...item, id: id() }));
    const existingPending = (existing.pending_additional_items as unknown as OrderItem[]) || [];
    const combinedPending = [...existingPending, ...newPending];

    const updated = await tx.order.update({
      where: { id: existing.id },
      data: {
        pending_additional_items: (combinedPending as unknown) as Prisma.InputJsonValue
      }
    });

    await tx.operationLog.create({
      data: {
        id: id(),
        action_type: "Siparişe Ek (Bekliyor)",
        table_no: existing.table_no
      }
    });
    
    publish({ type: "logs" });
    const mapped = mapOrder(updated);
    publish({ type: "orders", order: mapped });
    return mapped;
  });
}

export async function updateOrderStatus(orderId: string, status: OrderStatus): Promise<Order> {
  return await prisma.$transaction(async (tx) => {
    const existing = await tx.order.findUnique({ where: { id: orderId } });
    if (!existing) throw new Error("Sipariş bulunamadı");

    let data: Prisma.OrderUpdateInput = { status };
    let action_type = "Sipariş Onaylandı";

    if (status === "approved" && existing.pending_additional_items) {
      const items = (existing.items as unknown as OrderItem[]);
      const pending = (existing.pending_additional_items as unknown as OrderItem[]);
      const combined = [...items, ...pending];
      data.items = (combined as unknown) as Prisma.InputJsonValue;
      data.total = orderTotal(combined);
      data.pending_additional_items = Prisma.DbNull;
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
        action_type,
        table_no: updated.table_no
      }
    });

    publish({ type: "logs" });
    const mapped = mapOrder(updated);
    publish({ type: "orders", order: mapped });
    return mapped;
  });
}

export async function recordPayment(orderId: string, type: PaymentType, amount: number): Promise<Order> {
  return await prisma.$transaction(async (tx) => {
    const existing = await tx.order.findUnique({ where: { id: orderId } });
    if (!existing) throw new Error("Sipariş bulunamadı");

    const newPayment: Payment = { type, amount, at: new Date().toISOString() };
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
        action_type: "Ödeme Alındı",
        table_no: updated.table_no,
        amount
      }
    });

    publish({ type: "logs" });
    const mapped = mapOrder(updated);
    publish({ type: "orders", order: mapped });
    return mapped;
  });
}

export async function reverseLastPayment(orderId: string): Promise<Order> {
  return await prisma.$transaction(async (tx) => {
    const existing = await tx.order.findUnique({ where: { id: orderId } });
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
        action_type: "Ödeme İptal Edildi",
        table_no: updated.table_no,
        amount: removed.amount
      }
    });

    publish({ type: "logs" });
    const mapped = mapOrder(updated);
    publish({ type: "orders", order: mapped });
    return mapped;
  });
}

export async function mutateOrderItem(orderId: string, itemId: string, action: "inc" | "dec" | "delete" | "flag", flag?: ItemFlag | null): Promise<Order> {
  return await prisma.$transaction(async (tx) => {
    const existing = await tx.order.findUnique({ where: { id: orderId } });
    if (!existing) throw new Error("Sipariş bulunamadı");

    let items = (existing.items as unknown as OrderItem[]);
    const idx = items.findIndex((i) => i.id === itemId);
    if (idx === -1) throw new Error("Ürün bulunamadı");

    const item = { ...items[idx] };
    let action_type = "";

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
        action_type,
        table_no: updated.table_no,
        amount: action === "flag" && flag === "ikram" ? Number(item.price) * item.qty : null
      }
    });

    publish({ type: "logs" });
    const mapped = mapOrder(updated);
    publish({ type: "orders", order: mapped });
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
    image: row.image_url,
    station: row.station as any,
    subcategory: row.subcategory ?? undefined,
    options: row.options ? (row.options as any) : undefined,
    stockState: row.stock_state as any,
    availability
  };
}

export async function listProducts(): Promise<Product[]> {
  const products = await prisma.product.findMany();
  const availabilities = await prisma.productAvailability.findMany();
  
  return products.map(p => {
    const key = productKey(p.name);
    const av = availabilities.find(a => a.product_key === key);
    return mapProduct({ ...p, availability: av });
  });
}

export async function updateProductStation(productId: string, station: Product["station"]): Promise<Product> {
  const p = await prisma.product.update({
    where: { id: productId },
    data: { station }
  });
  publish({ type: "products" });
  const availabilities = await prisma.productAvailability.findMany();
  const av = availabilities.find(a => a.product_key === productKey(p.name));
  return mapProduct({ ...p, availability: av });
}

export async function upsertProduct(data: Product): Promise<Product> {
  const p = await prisma.product.upsert({
    where: { id: data.id },
    create: {
      id: data.id,
      name: data.name,
      category: data.category,
      description: data.description,
      price: data.price,
      image_url: data.image,
      station: data.station,
      subcategory: data.subcategory,
      options: (data.options as unknown) as Prisma.InputJsonValue,
      stock_state: data.stockState
    },
    update: {
      name: data.name,
      category: data.category,
      description: data.description,
      price: data.price,
      image_url: data.image,
      station: data.station,
      subcategory: data.subcategory,
      options: (data.options as unknown) as Prisma.InputJsonValue,
      stock_state: data.stockState
    }
  });
  publish({ type: "products" });
  const availabilities = await prisma.productAvailability.findMany();
  const av = availabilities.find(a => a.product_key === productKey(p.name));
  return mapProduct({ ...p, availability: av });
}

export async function deleteProduct(productId: string) {
  const p = await prisma.product.delete({ where: { id: productId } });
  publish({ type: "products" });
  return p;
}

// Availability
export async function listProductAvailability(): Promise<ProductAvailability[]> {
  const rows = await prisma.productAvailability.findMany();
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

export async function upsertProductAvailability(product_key: string, data: { disabled: boolean; disabled_mode: AvailabilityMode; disabled_until: string | null; stock_state: StockState | null }): Promise<ProductAvailability> {
  const av = await prisma.productAvailability.upsert({
    where: { product_key },
    create: {
      id: id(),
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

export async function patchProductAvailability(product_key: string, data: { disabled?: boolean; disabled_mode?: AvailabilityMode; disabled_until?: string | null; stock_state?: StockState | null }): Promise<ProductAvailability> {
  const existing = await prisma.productAvailability.findUnique({ where: { product_key } });
  return upsertProductAvailability(product_key, {
    disabled: data.disabled ?? existing?.disabled ?? false,
    disabled_mode: data.disabled_mode ?? (existing?.disabled_mode as AvailabilityMode) ?? null,
    disabled_until: data.disabled_until !== undefined ? data.disabled_until : existing?.disabled_until?.toISOString() ?? null,
    stock_state: data.stock_state !== undefined ? data.stock_state : (existing?.stock_state as StockState | null) ?? null
  });
}

export async function clearProductAvailability(product_key: string): Promise<void> {
  try {
    await prisma.productAvailability.delete({ where: { product_key } });
  } catch {}
  publish({ type: "availability" });
  publish({ type: "products" });
}

// Table Groups
export async function listTableGroups(): Promise<TableGroup[]> {
  const rows = await prisma.tableGroup.findMany({ orderBy: { created_at: 'asc' } });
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

export async function createTableGroup(memberTables: string[]): Promise<TableGroup> {
  const members = normalizeMembers(memberTables);
  if (members.length < 2) throw new Error("En az iki masa seçilmeli.");
  return await prisma.$transaction(async (tx) => {
    // Delete existing where member overlaps
    // Prisma can't do jsonb_array_elements easily, so we just fetch and filter
    const all = await tx.tableGroup.findMany();
    for (const g of all) {
      const gMembers = g.member_tables as string[];
      if (gMembers.some(m => members.includes(m))) {
        await tx.tableGroup.delete({ where: { id: g.id } });
      }
    }

    const group = await tx.tableGroup.create({
      data: {
        id: id(),
        master_table_no: members[0],
        member_tables: members
      }
    });

    await tx.operationLog.create({
      data: {
        id: id(),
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

export async function deleteTableGroup(groupId: string): Promise<TableGroup | null> {
  return await prisma.$transaction(async (tx) => {
    try {
      const group = await tx.tableGroup.delete({ where: { id: groupId } });
      await tx.operationLog.create({
        data: {
          id: id(),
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

// Push Subs
export async function upsertPushSubscription(data: { endpoint: string; keys: { p256dh: string; auth: string }; userAgent?: string | null }): Promise<PushSubscriptionRecord> {
  const sub = await prisma.pushSubscription.upsert({
    where: { endpoint: data.endpoint },
    create: {
      id: id(),
      endpoint: data.endpoint,
      keys: data.keys as any,
      user_agent: data.userAgent
    },
    update: {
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

export async function deletePushSubscription(endpoint: string): Promise<void> {
  try {
    await prisma.pushSubscription.delete({ where: { endpoint } });
  } catch {}
  publish({ type: "push" });
}

// Staff
export async function listStaff(role?: StaffRole): Promise<StaffMember[]> {
  const rows = await prisma.staff.findMany({
    where: role ? { role } : undefined,
    orderBy: { created_at: 'asc' }
  });
  return rows.map(r => ({
    id: r.id,
    name: r.name,
    password: r.password,
    role: r.role as StaffRole
  }));
}

export async function addStaff(data: { name: string; password: string; role: StaffRole }): Promise<StaffMember> {
  const staff = await prisma.staff.create({
    data: {
      id: id(),
      name: data.name,
      password: data.password,
      role: data.role
    }
  });
  return { ...staff, role: staff.role as StaffRole };
}

export async function deleteStaff(staffId: string): Promise<void> {
  await prisma.staff.deleteMany({
    where: { id: staffId, role: { not: 'admin' } }
  });
}

// Settings
export async function getSettings(): Promise<RestaurantSettings> {
  const settings = await prisma.restaurantSettings.findFirst({ orderBy: { created_at: 'asc' } });
  return {
    id: settings?.id ?? defaultSettings.id,
    total_tables: settings?.total_tables ?? defaultSettings.total_tables
  };
}

export async function updateSettings(total_tables: number): Promise<RestaurantSettings> {
  const existing = await prisma.restaurantSettings.findFirst({ orderBy: { created_at: 'asc' } });
  let settings;
  if (existing) {
    settings = await prisma.restaurantSettings.update({
      where: { id: existing.id },
      data: { total_tables }
    });
  } else {
    settings = await prisma.restaurantSettings.create({
      data: { id: id(), total_tables }
    });
  }
  publish({ type: "settings" });
  return { id: settings.id, total_tables: settings.total_tables };
}

// Logs
export async function listLogs(): Promise<OperationLog[]> {
  const rows = await prisma.operationLog.findMany({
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

// Closures
export async function closeDay(day_date: string): Promise<DayClosure> {
  const date = new Date(day_date);
  const closure = await prisma.dayClosure.upsert({
    where: { day_date: date },
    create: {
      id: id(),
      day_date: date
    },
    update: {
      closed_at: new Date()
    }
  });
  return {
    id: closure.id,
    day_date: closure.day_date.toISOString().split('T')[0], // yyyy-mm-dd
    closed_at: closure.closed_at.toISOString()
  };
}

export async function getDayClosure(day_date: string): Promise<DayClosure | null> {
  const date = new Date(day_date);
  const closure = await prisma.dayClosure.findUnique({ where: { day_date: date } });
  if (!closure) return null;
  return {
    id: closure.id,
    day_date: closure.day_date.toISOString().split('T')[0],
    closed_at: closure.closed_at.toISOString()
  };
}

export async function reopenDay(day_date: string): Promise<void> {
  try {
    await prisma.dayClosure.delete({ where: { day_date: new Date(day_date) } });
  } catch {}
  publish({ type: "logs" });
}
