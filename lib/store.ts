import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import { Pool, type PoolClient, type QueryResultRow } from "pg";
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
  var __nfcTurkeyPool: Pool | undefined;
  var __nfcTurkeySchemaReady: Promise<void> | undefined;
}

const emitter = globalThis.__nfcTurkeyEmitter ?? new EventEmitter();
emitter.setMaxListeners(100);
globalThis.__nfcTurkeyEmitter = emitter;

function getPool() {
  if (globalThis.__nfcTurkeyPool) return globalThis.__nfcTurkeyPool;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is required for the Postgres-backed store.");
  }
  const pool = new Pool({
    connectionString,
    ssl: { rejectUnauthorized: false },
    max: 8
  });
  globalThis.__nfcTurkeyPool = pool;
  return pool;
}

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

function jsonArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function nullableJsonArray<T>(value: unknown): T[] | null {
  const rows = jsonArray<T>(value);
  return rows.length ? rows : null;
}

function mapOrder(row: QueryResultRow): Order {
  return {
    id: String(row.id),
    table_no: String(row.table_no),
    items: jsonArray<OrderItem>(row.items),
    pending_additional_items: nullableJsonArray<OrderItem>(row.pending_additional_items),
    status: row.status as OrderStatus,
    total: Number(row.total ?? 0),
    payments: jsonArray<Payment>(row.payments),
    payment_type: row.payment_type ?? undefined,
    note: row.note ?? undefined,
    created_at: new Date(row.created_at).toISOString(),
    updated_at: new Date(row.updated_at).toISOString()
  };
}

function mapProduct(row: QueryResultRow): Product {
  const availability = row.availability_id
    ? ({
        id: String(row.availability_id),
        product_key: String(row.availability_product_key),
        disabled: Boolean(row.availability_disabled),
        disabled_mode: (row.availability_disabled_mode ?? null) as AvailabilityMode,
        disabled_until: row.availability_disabled_until ? new Date(row.availability_disabled_until).toISOString() : null,
        stock_state: (row.availability_stock_state ?? null) as StockState | null,
        updated_at: new Date(row.availability_updated_at).toISOString()
      } satisfies ProductAvailability)
    : null;
  return {
    id: String(row.id),
    name: String(row.name),
    category: String(row.category),
    description: String(row.description ?? ""),
    price: Number(row.price ?? 0),
    image: String(row.image_url ?? row.image ?? ""),
    station: (row.station ?? null) as Product["station"],
    subcategory: row.subcategory ?? undefined,
    options: row.options ?? undefined,
    stockState: (availability?.stock_state ?? row.stock_state ?? null) as StockState | null,
    availability
  };
}

function mapAvailability(row: QueryResultRow): ProductAvailability {
  return {
    id: String(row.id),
    product_key: String(row.product_key),
    disabled: Boolean(row.disabled),
    disabled_mode: (row.disabled_mode ?? null) as AvailabilityMode,
    disabled_until: row.disabled_until ? new Date(row.disabled_until).toISOString() : null,
    stock_state: (row.stock_state ?? null) as StockState | null,
    updated_at: new Date(row.updated_at).toISOString()
  };
}

function mapTableGroup(row: QueryResultRow): TableGroup {
  return {
    id: String(row.id),
    master_table_no: String(row.master_table_no),
    member_tables: jsonArray<string>(row.member_tables).map(String),
    created_at: new Date(row.created_at).toISOString()
  };
}

function mapPushSubscription(row: QueryResultRow): PushSubscriptionRecord {
  return {
    id: String(row.id),
    endpoint: String(row.endpoint),
    keys: row.keys as { p256dh: string; auth: string },
    user_agent: row.user_agent ?? null,
    created_at: new Date(row.created_at).toISOString(),
    updated_at: new Date(row.updated_at).toISOString()
  };
}

async function ensureSchema() {
  if (globalThis.__nfcTurkeySchemaReady) return globalThis.__nfcTurkeySchemaReady;
  globalThis.__nfcTurkeySchemaReady = (async () => {
    const pool = getPool();
    await pool.query(`
      create table if not exists restaurant_settings (
        id uuid primary key,
        total_tables integer not null default 16,
        created_at timestamptz not null default now()
      );
      create table if not exists orders (
        id uuid primary key,
        table_no text not null,
        items jsonb not null default '[]'::jsonb,
        pending_additional_items jsonb,
        status text not null default 'new',
        total numeric not null default 0,
        payments jsonb not null default '[]'::jsonb,
        payment_type text,
        note text,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now()
      );
      create index if not exists orders_status_created_idx on orders (status, created_at desc);
      create index if not exists orders_table_status_idx on orders (table_no, status);
      create table if not exists products (
        id text primary key,
        name text not null,
        category text not null,
        description text not null default '',
        price numeric not null default 0,
        image_url text not null default '',
        station text,
        subcategory text,
        options jsonb,
        stock_state text,
        created_at timestamptz not null default now()
      );
      create table if not exists staff (
        id uuid primary key,
        name text not null,
        password text not null,
        role text not null,
        created_at timestamptz not null default now()
      );
      create table if not exists operation_logs (
        id uuid primary key,
        action_type text not null,
        table_no text,
        amount numeric,
        staff_name text,
        meta jsonb,
        created_at timestamptz not null default now()
      );
      create table if not exists day_closures (
        id uuid primary key,
        day_date date not null unique,
        closed_at timestamptz not null default now()
      );
      create table if not exists table_groups (
        id uuid primary key,
        master_table_no text not null,
        member_tables jsonb not null default '[]'::jsonb,
        created_at timestamptz not null default now()
      );
      create table if not exists product_availability (
        id uuid primary key,
        product_key text not null unique,
        disabled boolean not null default false,
        disabled_mode text,
        disabled_until timestamptz,
        stock_state text,
        updated_at timestamptz not null default now()
      );
      create table if not exists push_subscriptions (
        id uuid primary key,
        endpoint text not null unique,
        keys jsonb not null,
        user_agent text,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now()
      );
      alter table restaurant_settings add column if not exists total_tables integer not null default 16;
      alter table orders add column if not exists pending_additional_items jsonb;
      alter table orders add column if not exists payments jsonb not null default '[]'::jsonb;
      alter table orders add column if not exists payment_type text;
      alter table orders add column if not exists note text;
      alter table orders add column if not exists updated_at timestamptz not null default now();
      alter table products add column if not exists description text not null default '';
      alter table products add column if not exists price numeric not null default 0;
      alter table products add column if not exists image_url text not null default '';
      alter table products add column if not exists station text;
      alter table products add column if not exists subcategory text;
      alter table products add column if not exists options jsonb;
      alter table products add column if not exists stock_state text;
      alter table table_groups add column if not exists master_table_no text not null default '';
      alter table table_groups add column if not exists member_tables jsonb not null default '[]'::jsonb;
      alter table product_availability add column if not exists disabled boolean not null default false;
      alter table product_availability add column if not exists disabled_mode text;
      alter table product_availability add column if not exists disabled_until timestamptz;
      alter table product_availability add column if not exists stock_state text;
      alter table product_availability add column if not exists updated_at timestamptz not null default now();
      alter table push_subscriptions add column if not exists keys jsonb not null default '{}'::jsonb;
      alter table push_subscriptions add column if not exists user_agent text;
      alter table push_subscriptions add column if not exists updated_at timestamptz not null default now();
    `);
    await seedDefaults(pool);
  })();
  return globalThis.__nfcTurkeySchemaReady;
}

async function seedDefaults(pool: Pool) {
  await pool.query(
    `insert into restaurant_settings (id, total_tables)
     values ($1, $2)
     on conflict (id) do nothing`,
    [defaultSettings.id, defaultSettings.total_tables]
  );

  for (const member of defaultStaff) {
    await pool.query(
      `insert into staff (id, name, password, role)
       values ($1, $2, $3, $4)
       on conflict (id) do nothing`,
      [member.id, member.name, member.password, member.role]
    );
  }

  await pool.query(
    `delete from products where id = any($1::text[])`,
    [["izgara-dana-bonfile", "izgara-kofte", "sicak-mantar-sote", "soguk-antipasti-tabagi", "akdeniz-salatasi", "sezar-salata", "sutlac", "cikolatali-sufle", "haydari", "koz-patlican", "coca-cola-zero", "yeni-raki-35cl", "tekirdag-raki-70cl", "yeni-raki-kadeh", "tekirdag-raki-kadeh", "bomonti-filtresiz", "smirnoff-vodka", "bacardi-rom", "beefeater-gin", "bombay-sapphire", "aperol", "campari", "urla-sunset", "bi-urla-spritz", "mojito", "negroni", "jack-daniels", "chivas-regal-12", "kup-beyaz-kadeh", "kup-kirmizi-sise", "pamukkale-nodus-kadeh", "pamukkale-anfora-sise", "suvla-sur-kadeh", "suvla-reserve-sise", "vinkara-kalecik-karasi-kadeh", "vinkara-reserve-sise", "urla-nexus-kadeh", "urla-tempus-sise", "usca-beyaz-kadeh", "usca-kirmizi-sise"]]
  );

  for (const product of defaultProducts) {
    await pool.query(
      `insert into products (id, name, category, description, price, image_url, station, subcategory, options, stock_state)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10)
       on conflict (id) do update set
         name = excluded.name,
         category = excluded.category,
         description = excluded.description,
         price = excluded.price,
         image_url = excluded.image_url,
         station = excluded.station,
         subcategory = excluded.subcategory,
         options = excluded.options,
         stock_state = excluded.stock_state`,
      [
        product.id,
        product.name,
        product.category,
        product.description,
        product.price,
        product.image,
        product.station,
        product.subcategory ?? null,
        product.options ? JSON.stringify(product.options) : null,
        product.stockState ?? null
      ]
    );
  }
}

async function transaction<T>(fn: (client: PoolClient) => Promise<T>) {
  await ensureSchema();
  const client = await getPool().connect();
  try {
    await client.query("begin");
    const result = await fn(client);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

async function insertLog(client: PoolClient, data: Omit<OperationLog, "id">) {
  await client.query(
    `insert into operation_logs (id, action_type, table_no, amount, staff_name, meta, created_at)
     values ($1, $2, $3, $4, $5, $6::jsonb, $7)`,
    [
      id(),
      data.action_type,
      data.table_no ?? null,
      data.amount ?? null,
      data.staff_name ?? null,
      data.meta ? JSON.stringify(data.meta) : null,
      data.created_at
    ]
  );
}

async function validateOrderItems(client: PoolClient, items: OrderItem[]) {
  const productIds = Array.from(new Set(items.map((item) => item.productId).filter(Boolean)));
  if (!productIds.length) return;
  const rows = await client.query(
    `select id, name from products where id = any($1::text[])`,
    [productIds]
  );
  const byId = new Map(rows.rows.map((row) => [String(row.id), row]));
  for (const item of items) {
    const row = byId.get(item.productId);
    if (!row) continue;
    const key = productKey(String(row.name));
    const fallback = await client.query(`select * from product_availability where product_key = $1 limit 1`, [key]);
    const availability = fallback.rowCount ? mapAvailability(fallback.rows[0]) : null;
    if (availability?.stock_state === "out" || isAvailabilityDisabled(availability)) {
      throw new Error(`${row.name} şu anda siparişe kapalı.`);
    }
  }
}

export async function listOrders(options: { active?: boolean; startIso?: string; endIso?: string; station?: "kitchen" | "bar" } = {}) {
  await ensureSchema();
  const where: string[] = [];
  const values: unknown[] = [];
  if (options.active) {
    values.push(["new", "approved", "served", "paid"]);
    where.push(`status = any($${values.length}::text[])`);
  }
  if (options.startIso) {
    values.push(options.startIso);
    where.push(`created_at >= $${values.length}::timestamptz`);
  }
  if (options.endIso) {
    values.push(options.endIso);
    where.push(`created_at < $${values.length}::timestamptz`);
  }
  if (options.station) {
    values.push(options.station);
    where.push(`exists (select 1 from jsonb_array_elements(coalesce(items, '[]'::jsonb)) item where item->>'station' = $${values.length})`);
  }
  const result = await getPool().query(
    `select * from orders ${where.length ? `where ${where.join(" and ")}` : ""} order by created_at desc limit 500`,
    values
  );
  return result.rows.map(mapOrder);
}

export async function createOrder(payload: { table_no: string; items: OrderItem[]; note?: string }) {
  return transaction(async (client) => {
    await validateOrderItems(client, payload.items);
    const now = new Date().toISOString();
    const existingResult = await client.query(
      `select * from orders where table_no = $1 and status = any($2::text[]) order by created_at desc limit 1 for update`,
      [payload.table_no, ["new", "approved", "served"]]
    );
    if (existingResult.rowCount) {
      const existing = mapOrder(existingResult.rows[0]);
      const additional = payload.items.map((item) => ({ ...item, id: id() }));
      const pending = [...(existing.pending_additional_items ?? []), ...additional];
      const total = orderTotal([...existing.items, ...pending]);
      const updatedResult = await client.query(
        `update orders set pending_additional_items = $2::jsonb, total = $3, updated_at = $4 where id = $1 returning *`,
        [existing.id, JSON.stringify(pending), total, now]
      );
      const order = mapOrder(updatedResult.rows[0]);
      await insertLog(client, {
        action_type: "Ek Sipariş",
        table_no: order.table_no,
        created_at: now,
        meta: { count: additional.length }
      });
      publish({ type: "orders", order });
      return order;
    }

    const items = payload.items.map((item) => ({ ...item, id: id() }));
    const orderId = id();
    const result = await client.query(
      `insert into orders (id, table_no, items, pending_additional_items, status, total, payments, note, created_at, updated_at)
       values ($1, $2, $3::jsonb, null, 'new', $4, '[]'::jsonb, $5, $6, $6)
       returning *`,
      [orderId, payload.table_no, JSON.stringify(items), orderTotal(items), payload.note ?? null, now]
    );
    const order = mapOrder(result.rows[0]);
    await insertLog(client, {
      action_type: "Masa Açıldı",
      table_no: order.table_no,
      created_at: now,
      meta: { count: order.items.length }
    });
    publish({ type: "orders", order });
    return order;
  });
}

export async function addOrderItemsForTable(payload: { table_no: string; items: OrderItem[] }) {
  return transaction(async (client) => {
    await validateOrderItems(client, payload.items);
    const now = new Date().toISOString();
    const existingResult = await client.query(
      `select * from orders where table_no = $1 and status = any($2::text[]) order by created_at desc limit 1 for update`,
      [payload.table_no, ["new", "approved", "served", "paid"]]
    );
    const additional = payload.items.map((item) => ({ ...item, id: id() }));

    if (existingResult.rowCount) {
      const existing = mapOrder(existingResult.rows[0]);
      const items = [...existing.items, ...additional];
      const nextStatus: OrderStatus = existing.status === "paid" || existing.status === "served" ? "approved" : existing.status;
      const updatedResult = await client.query(
        `update orders
         set items = $2::jsonb, status = $3, total = $4, updated_at = $5
         where id = $1 returning *`,
        [existing.id, JSON.stringify(items), nextStatus, orderTotal(items), now]
      );
      const order = mapOrder(updatedResult.rows[0]);
      await insertLog(client, {
        action_type: "Servis Eklendi",
        table_no: order.table_no,
        created_at: now,
        meta: { count: additional.length }
      });
      publish({ type: "orders", order });
      publish({ type: "logs" });
      return order;
    }

    const result = await client.query(
      `insert into orders (id, table_no, items, pending_additional_items, status, total, payments, created_at, updated_at)
       values ($1, $2, $3::jsonb, null, 'approved', $4, '[]'::jsonb, $5, $5)
       returning *`,
      [id(), payload.table_no, JSON.stringify(additional), orderTotal(additional), now]
    );
    const order = mapOrder(result.rows[0]);
    await insertLog(client, {
      action_type: "Masa Aç / Servis Eklendi",
      table_no: order.table_no,
      created_at: now,
      meta: { count: additional.length }
    });
    publish({ type: "orders", order });
    publish({ type: "logs" });
    return order;
  });
}

export async function updateOrderStatus(orderId: string, status: OrderStatus) {
  return transaction(async (client) => {
    const result = await client.query(`select * from orders where id = $1 for update`, [orderId]);
    if (!result.rowCount) throw new Error("Order not found");
    const current = mapOrder(result.rows[0]);
    const items = status === "approved" && current.pending_additional_items?.length ? [...current.items, ...current.pending_additional_items] : current.items;
    const pending = status === "approved" ? null : current.pending_additional_items;
    const now = new Date().toISOString();
    const updated = await client.query(
      `update orders
       set status = $2, items = $3::jsonb, pending_additional_items = $4::jsonb, total = $5, updated_at = $6
       where id = $1 returning *`,
      [orderId, status, JSON.stringify(items), pending ? JSON.stringify(pending) : null, orderTotal(items), now]
    );
    const order = mapOrder(updated.rows[0]);
    await insertLog(client, {
      action_type: status === "approved" ? "Sipariş Onaylandı" : status === "served" ? "Servis Edildi" : status === "cancelled" ? "Sipariş İptal" : status === "completed" ? "Masa Kapatıldı" : "Durum Güncellendi",
      table_no: order.table_no,
      created_at: now,
      meta: { status }
    });
    publish({ type: "orders", order });
    return order;
  });
}

export async function recordPayment(orderId: string, type: PaymentType, amount: number) {
  return transaction(async (client) => {
    const result = await client.query(`select * from orders where id = $1 for update`, [orderId]);
    if (!result.rowCount) throw new Error("Order not found");
    const order = mapOrder(result.rows[0]);
    const at = new Date().toISOString();
    const payments = [...order.payments, { type, amount: Number(amount.toFixed(2)), at }];
    const paid = payments.reduce((sum, payment) => sum + Number(payment.amount), 0);
    const nextStatus = paid + 0.001 >= order.total ? "paid" : order.status;
    const updated = await client.query(
      `update orders set payments = $2::jsonb, status = $3, payment_type = $4, updated_at = $5 where id = $1 returning *`,
      [orderId, JSON.stringify(payments), nextStatus, nextStatus === "paid" ? type : order.payment_type ?? null, at]
    );
    const nextOrder = mapOrder(updated.rows[0]);
    await insertLog(client, {
      action_type: type === "cash" ? "Nakit Ödeme" : "Kart Ödeme",
      table_no: nextOrder.table_no,
      amount,
      created_at: at
    });
    publish({ type: "orders", order: nextOrder });
    return nextOrder;
  });
}

export async function reverseLastPayment(orderId: string) {
  return transaction(async (client) => {
    const result = await client.query(`select * from orders where id = $1 for update`, [orderId]);
    if (!result.rowCount) throw new Error("Order not found");
    const order = mapOrder(result.rows[0]);
    if (!order.payments.length) throw new Error("Geri alınacak ödeme yok.");
    const removed = order.payments[order.payments.length - 1];
    const payments = order.payments.slice(0, -1);
    const paid = payments.reduce((sum, payment) => sum + Number(payment.amount), 0);
    const nextStatus: OrderStatus = order.status === "paid" && paid + 0.001 < order.total ? "served" : order.status;
    const at = new Date().toISOString();
    const updated = await client.query(
      `update orders set payments = $2::jsonb, status = $3, payment_type = $4, updated_at = $5 where id = $1 returning *`,
      [orderId, JSON.stringify(payments), nextStatus, payments.at(-1)?.type ?? null, at]
    );
    const nextOrder = mapOrder(updated.rows[0]);
    await insertLog(client, {
      action_type: "Ödeme Geri Alındı",
      table_no: nextOrder.table_no,
      amount: removed.amount,
      created_at: at,
      meta: { type: removed.type }
    });
    publish({ type: "orders", order: nextOrder });
    publish({ type: "logs" });
    return nextOrder;
  });
}

export async function mutateOrderItem(orderId: string, itemId: string, action: "inc" | "dec" | "delete" | "flag", flag?: ItemFlag | null) {
  return transaction(async (client) => {
    const result = await client.query(`select * from orders where id = $1 for update`, [orderId]);
    if (!result.rowCount) throw new Error("Order not found");
    const order = mapOrder(result.rows[0]);
    const index = order.items.findIndex((item) => item.id === itemId);
    if (index < 0) throw new Error("Item not found");
    if (action === "inc") order.items[index].qty += 1;
    if (action === "dec") order.items[index].qty = Math.max(1, order.items[index].qty - 1);
    if (action === "flag") order.items[index].flag = flag ?? null;
    const logItem = order.items[index];
    if (action === "delete") order.items.splice(index, 1);
    const now = new Date().toISOString();
    const updated = await client.query(
      `update orders set items = $2::jsonb, total = $3, updated_at = $4 where id = $1 returning *`,
      [orderId, JSON.stringify(order.items), orderTotal(order.items), now]
    );
    const nextOrder = mapOrder(updated.rows[0]);
    if (action === "flag") {
      await insertLog(client, {
        action_type: flag === "ikram" ? "İkram" : flag === "zayi" ? "Zayi" : flag === "iptal" ? "Ürün İptal" : "Ürün Güncellendi",
        table_no: nextOrder.table_no,
        created_at: now,
        meta: { name: logItem?.name, qty: logItem?.qty }
      });
    }
    publish({ type: "orders", order: nextOrder });
    return nextOrder;
  });
}

export async function listProducts() {
  await ensureSchema();
  const [productsResult, availabilityResult] = await Promise.all([
    getPool().query(`select * from products order by category, name`),
    getPool().query(`select * from product_availability`)
  ]);
  const availabilityByKey = new Map(availabilityResult.rows.map((row) => [String(row.product_key), mapAvailability(row)]));
  const categoryOrder = new Map(defaultCategories.map((category, index) => [category.id, index]));
  const productOrder = new Map(defaultProducts.map((product, index) => [product.id, index]));
  return productsResult.rows.map((row) => {
    const product = mapProduct(row);
    const availability = availabilityByKey.get(productKey(product.name)) ?? product.availability ?? null;
    return {
      ...product,
      availability,
      stockState: availability?.stock_state ?? product.stockState ?? null
    };
  }).sort((left, right) => {
    const categoryDiff = (categoryOrder.get(left.category) ?? 999) - (categoryOrder.get(right.category) ?? 999);
    if (categoryDiff !== 0) return categoryDiff;
    return (productOrder.get(left.id) ?? 9999) - (productOrder.get(right.id) ?? 9999) || left.name.localeCompare(right.name, "tr");
  });
}

export async function updateProductStation(productId: string, station: Product["station"]) {
  await ensureSchema();
  const result = await getPool().query(`update products set station = $2 where id = $1 returning *`, [productId, station]);
  if (!result.rowCount) throw new Error("Product not found");
  const product = mapProduct(result.rows[0]);
  publish({ type: "products" });
  return product;
}

export async function upsertProduct(data: Product) {
  await ensureSchema();
  const result = await getPool().query(
    `insert into products (id, name, category, description, price, image_url, station, subcategory, options, stock_state)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10)
     on conflict (id) do update set
       name = excluded.name,
       category = excluded.category,
       description = excluded.description,
       price = excluded.price,
       image_url = excluded.image_url,
       station = excluded.station,
       subcategory = excluded.subcategory,
       options = excluded.options,
       stock_state = excluded.stock_state
     returning *`,
    [
      data.id,
      data.name,
      data.category,
      data.description,
      data.price,
      data.image,
      data.station,
      data.subcategory ?? null,
      data.options ? JSON.stringify(data.options) : null,
      data.stockState ?? null
    ]
  );
  const product = mapProduct(result.rows[0]);
  publish({ type: "products" });
  return product;
}

export async function deleteProduct(productId: string) {
  await ensureSchema();
  const result = await getPool().query(`delete from products where id = $1 returning *`, [productId]);
  if (!result.rowCount) return null;
  const product = mapProduct(result.rows[0]);
  publish({ type: "products" });
  return product;
}

export async function listProductAvailability() {
  await ensureSchema();
  const result = await getPool().query(`select * from product_availability order by product_key`);
  return result.rows.map(mapAvailability);
}

export async function upsertProductAvailability(
  product_key: string,
  data: { disabled?: boolean; disabled_mode?: AvailabilityMode; disabled_until?: string | null; stock_state?: StockState | null }
) {
  await ensureSchema();
  const now = new Date().toISOString();
  const result = await getPool().query(
    `insert into product_availability (id, product_key, disabled, disabled_mode, disabled_until, stock_state, updated_at)
     values ($1, $2, $3, $4, $5::timestamptz, $6, $7)
     on conflict (product_key) do update set
       disabled = excluded.disabled,
       disabled_mode = excluded.disabled_mode,
       disabled_until = excluded.disabled_until,
       stock_state = excluded.stock_state,
       updated_at = excluded.updated_at
     returning *`,
    [id(), product_key, data.disabled ?? false, data.disabled_mode ?? null, data.disabled_until ?? null, data.stock_state ?? null, now]
  );
  const availability = mapAvailability(result.rows[0]);
  publish({ type: "availability" });
  publish({ type: "products" });
  return availability;
}

export async function patchProductAvailability(
  product_key: string,
  data: { disabled?: boolean; disabled_mode?: AvailabilityMode; disabled_until?: string | null; stock_state?: StockState | null }
) {
  await ensureSchema();
  const current = await getPool().query(`select * from product_availability where product_key = $1 limit 1`, [product_key]);
  const existing = current.rowCount ? mapAvailability(current.rows[0]) : null;
  return upsertProductAvailability(product_key, {
    disabled: data.disabled ?? existing?.disabled ?? false,
    disabled_mode: data.disabled_mode ?? existing?.disabled_mode ?? null,
    disabled_until: data.disabled_until !== undefined ? data.disabled_until : existing?.disabled_until ?? null,
    stock_state: data.stock_state !== undefined ? data.stock_state : existing?.stock_state ?? null
  });
}

export async function clearProductAvailability(product_key: string) {
  await ensureSchema();
  await getPool().query(`delete from product_availability where product_key = $1`, [product_key]);
  publish({ type: "availability" });
  publish({ type: "products" });
}

export async function listTableGroups() {
  await ensureSchema();
  const result = await getPool().query(`select * from table_groups order by created_at asc`);
  return result.rows.map(mapTableGroup);
}

function normalizeMembers(memberTables: string[]) {
  const unique = Array.from(new Set(memberTables.map((table) => String(table).trim()).filter(Boolean)));
  return unique.sort((left, right) => {
    const a = Number(left);
    const b = Number(right);
    return Number.isFinite(a) && Number.isFinite(b) ? a - b : left.localeCompare(right, "tr");
  });
}

export async function createTableGroup(memberTables: string[]) {
  const members = normalizeMembers(memberTables);
  if (members.length < 2) throw new Error("En az iki masa seçilmeli.");
  return transaction(async (client) => {
    await client.query(
      `delete from table_groups
       where exists (
         select 1 from jsonb_array_elements_text(member_tables) member
         where member = any($1::text[])
       )`,
      [members]
    );
    const result = await client.query(
      `insert into table_groups (id, master_table_no, member_tables)
       values ($1, $2, $3::jsonb)
       returning *`,
      [id(), members[0], JSON.stringify(members)]
    );
    await insertLog(client, {
      action_type: "Masa Birleştirildi",
      table_no: members.join(" + "),
      created_at: new Date().toISOString(),
      meta: { members }
    });
    const group = mapTableGroup(result.rows[0]);
    publish({ type: "table_groups" });
    publish({ type: "logs" });
    return group;
  });
}

export async function deleteTableGroup(groupId: string) {
  return transaction(async (client) => {
    const result = await client.query(`delete from table_groups where id = $1 returning *`, [groupId]);
    if (!result.rowCount) return null;
    const group = mapTableGroup(result.rows[0]);
    await insertLog(client, {
      action_type: "Masa Ayrıldı",
      table_no: group.member_tables.join(" + "),
      created_at: new Date().toISOString(),
      meta: { members: group.member_tables }
    });
    publish({ type: "table_groups" });
    publish({ type: "logs" });
    return group;
  });
}

export async function upsertPushSubscription(data: { endpoint: string; keys: { p256dh: string; auth: string }; userAgent?: string | null }) {
  await ensureSchema();
  const now = new Date().toISOString();
  const result = await getPool().query(
    `insert into push_subscriptions (id, endpoint, keys, user_agent, created_at, updated_at)
     values ($1, $2, $3::jsonb, $4, $5, $5)
     on conflict (endpoint) do update set keys = excluded.keys, user_agent = excluded.user_agent, updated_at = excluded.updated_at
     returning *`,
    [id(), data.endpoint, JSON.stringify(data.keys), data.userAgent ?? null, now]
  );
  publish({ type: "push" });
  return mapPushSubscription(result.rows[0]);
}

export async function deletePushSubscription(endpoint: string) {
  await ensureSchema();
  await getPool().query(`delete from push_subscriptions where endpoint = $1`, [endpoint]);
  publish({ type: "push" });
}

export async function listStaff(role?: StaffRole) {
  await ensureSchema();
  const result = await getPool().query(
    `select id, name, password, role from staff ${role ? "where role = $1" : ""} order by created_at asc`,
    role ? [role] : []
  );
  return result.rows.map((row) => ({
    id: String(row.id),
    name: String(row.name),
    password: String(row.password),
    role: row.role as StaffRole
  })) satisfies StaffMember[];
}

export async function addStaff(data: { name: string; password: string; role: StaffRole }) {
  await ensureSchema();
  const result = await getPool().query(
    `insert into staff (id, name, password, role) values ($1, $2, $3, $4) returning id, name, password, role`,
    [id(), data.name, data.password, data.role]
  );
  return result.rows[0] as StaffMember;
}

export async function deleteStaff(staffId: string) {
  await ensureSchema();
  await getPool().query(`delete from staff where id = $1 and role <> 'admin'`, [staffId]);
}

export async function getSettings() {
  await ensureSchema();
  const result = await getPool().query(`select id, total_tables from restaurant_settings order by created_at asc limit 1`);
  return {
    id: String(result.rows[0]?.id ?? defaultSettings.id),
    total_tables: Number(result.rows[0]?.total_tables ?? defaultSettings.total_tables)
  } satisfies RestaurantSettings;
}

export async function updateSettings(total_tables: number) {
  await ensureSchema();
  const result = await getPool().query(
    `update restaurant_settings set total_tables = $1 where id = (select id from restaurant_settings order by created_at asc limit 1) returning id, total_tables`,
    [total_tables]
  );
  const row = result.rows[0];
  publish({ type: "settings" });
  return { id: String(row.id), total_tables: Number(row.total_tables) } satisfies RestaurantSettings;
}

export async function listLogs() {
  await ensureSchema();
  const result = await getPool().query(`select * from operation_logs order by created_at desc limit 200`);
  return result.rows.map((row) => ({
    id: String(row.id),
    action_type: String(row.action_type),
    table_no: row.table_no ?? null,
    amount: row.amount == null ? null : Number(row.amount),
    staff_name: row.staff_name ?? null,
    meta: row.meta ?? undefined,
    created_at: new Date(row.created_at).toISOString()
  })) satisfies OperationLog[];
}

export async function closeDay(day_date: string) {
  await ensureSchema();
  const result = await getPool().query(
    `insert into day_closures (id, day_date) values ($1, $2::date)
     on conflict (day_date) do update set day_date = excluded.day_date
     returning id, day_date, closed_at`,
    [id(), day_date]
  );
  return {
    id: String(result.rows[0].id),
    day_date: String(result.rows[0].day_date),
    closed_at: new Date(result.rows[0].closed_at).toISOString()
  } satisfies DayClosure;
}

export async function getDayClosure(day_date: string) {
  await ensureSchema();
  const result = await getPool().query(`select id, day_date, closed_at from day_closures where day_date = $1::date limit 1`, [day_date]);
  if (!result.rowCount) return null;
  return {
    id: String(result.rows[0].id),
    day_date: String(result.rows[0].day_date),
    closed_at: new Date(result.rows[0].closed_at).toISOString()
  } satisfies DayClosure;
}

export async function reopenDay(day_date: string) {
  await ensureSchema();
  await getPool().query(`delete from day_closures where day_date = $1::date`, [day_date]);
  publish({ type: "logs" });
}
