export type OrderStatus = "new" | "approved" | "served" | "paid" | "completed" | "cancelled";
export type PaymentType = "cash" | "card";
export type ItemFlag = "ikram" | "iptal" | "zayi";
export type Station = "kitchen" | "bar" | null;
export type StaffRole = "admin" | "garson" | "kasiyer" | "mutfak" | "bar";
export type StockState = "in_stock" | "low" | "out";
export type AvailabilityMode = "today" | "forever" | "until" | null;

export type OptionGroup =
  | { key: string; label: string; mode: "single"; values: string[] }
  | { key: string; label: string; mode: "multi"; values: string[]; max?: number }
  | { key: string; label: string; mode: "portion"; values: Array<{ name: string; price: number }> };

export interface Category {
  id: string;
  label: string;
  image: string;
  dark?: boolean;
}

export interface Product {
  id: string;
  name: string;
  category: string;
  description: string;
  price: number;
  image: string;
  station: Station;
  subcategory?: string;
  options?: OptionGroup[];
  stockState?: StockState | null;
  availability?: ProductAvailability | null;
}

export interface OrderItem {
  id: string;
  productId: string;
  name: string;
  price: number;
  qty: number;
  category: string;
  station: Station;
  flag?: ItemFlag | null;
  paid?: boolean;
}

export interface Payment {
  type: PaymentType;
  amount: number;
  at: string;
}

export interface Order {
  id: string;
  table_no: string;
  items: OrderItem[];
  pending_additional_items: OrderItem[] | null;
  status: OrderStatus;
  total: number;
  payments: Payment[];
  payment_type?: PaymentType;
  note?: string;
  created_at: string;
  updated_at: string;
}

export interface RestaurantSettings {
  id: string;
  total_tables: number;
}

export interface StaffMember {
  id: string;
  name: string;
  password: string;
  role: StaffRole;
}

export interface OperationLog {
  id: string;
  action_type: string;
  table_no?: string | null;
  amount?: number | null;
  staff_name?: string | null;
  meta?: Record<string, unknown>;
  created_at: string;
}

export interface DayClosure {
  id: string;
  day_date: string;
  closed_at: string;
}

export interface TableGroup {
  id: string;
  master_table_no: string;
  member_tables: string[];
  created_at: string;
}

export interface ProductAvailability {
  id: string;
  product_key: string;
  disabled: boolean;
  disabled_mode: AvailabilityMode;
  disabled_until: string | null;
  stock_state: StockState | null;
  updated_at: string;
}

export interface PushSubscriptionRecord {
  id: string;
  endpoint: string;
  keys: { p256dh: string; auth: string };
  user_agent?: string | null;
  created_at: string;
  updated_at: string;
}

export interface DatabaseShape {
  orders: Order[];
  staff: StaffMember[];
  settings: RestaurantSettings;
  operation_logs: OperationLog[];
  day_closures: DayClosure[];
  products: Product[];
  table_groups: TableGroup[];
  product_availability: ProductAvailability[];
  push_subscriptions: PushSubscriptionRecord[];
}
