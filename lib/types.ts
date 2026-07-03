export type OrderStatus = "new" | "approved" | "paid" | "completed" | "cancelled";
export type PaymentType = "cash" | "card";
export type ItemFlag = "ikram" | "iptal" | "zayi";
export type Station = "kitchen" | "bar" | null;
export type StaffRole = "admin" | "garson" | "kasiyer" | "mutfak" | "bar";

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
  stockState?: "low" | "out" | null;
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

export interface DatabaseShape {
  orders: Order[];
  staff: StaffMember[];
  settings: RestaurantSettings;
  operation_logs: OperationLog[];
  day_closures: DayClosure[];
  products: Product[];
}
