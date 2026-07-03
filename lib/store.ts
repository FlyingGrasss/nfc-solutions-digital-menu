import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import { Pool, type PoolClient, type QueryResultRow } from "pg";
import { defaultSettings, defaultStaff, products as defaultProducts } from "./menu-data";
import type { DayClosure, ItemFlag, OperationLog, Order, OrderItem, OrderStatus, Payment, PaymentType, Product, RestaurantSettings, StaffMember, StaffRole, Station } from "./types";

type EventPayload = { type: "orders" | "products" | "settings" | "logs"; order?: Order };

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
  return {
    id: String(row.id),
    name: String(row.name),
    category: String(row.category),
    description: String(row.description ?? ""),
    price: Number(row.price ?? 0),
    image: String(row.image_url ?? row.image ?? ""),
    station: (row.station ?? null) as Station,
    subcategory: row.subcategory ?? undefined,
    options: row.options ?? undefined,
    stockState: row.stock_state ?? null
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

  for (const product of defaultProducts) {
    await pool.query(
      `insert into products (id, name, category, description, price, image_url, station, subcategory, options, stock_state)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10)
       on conflict (id) do nothing`,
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

export async function listOrders(options: { active?: boolean; startIso?: string; endIso?: string; station?: "kitchen" | "bar" } = {}) {
  await ensureSchema();
  const where: string[] = [];
  const values: unknown[] = [];
  if (options.active) {
    values.push(["new", "approved", "paid"]);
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
    const now = new Date().toISOString();
    const existingResult = await client.query(
      `select * from orders where table_no = $1 and status = any($2::text[]) order by created_at desc limit 1 for update`,
      [payload.table_no, ["new", "approved"]]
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
      action_type: status === "approved" ? "Sipariş Onaylandı" : status === "cancelled" ? "Sipariş İptal" : status === "completed" ? "Masa Kapatıldı" : "Durum Güncellendi",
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
  const result = await getPool().query(`select * from products order by category, name`);
  return result.rows.map(mapProduct);
}

export async function updateProductStation(productId: string, station: Product["station"]) {
  await ensureSchema();
  const result = await getPool().query(`update products set station = $2 where id = $1 returning *`, [productId, station]);
  if (!result.rowCount) throw new Error("Product not found");
  const product = mapProduct(result.rows[0]);
  publish({ type: "products" });
  return product;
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
