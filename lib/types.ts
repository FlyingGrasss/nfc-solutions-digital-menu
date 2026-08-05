export type OrderStatus = "new" | "approved" | "ready" | "served" | "paid" | "completed" | "cancelled";
export type OrderType = "primary" | "additional";
export type PaymentType = "cash" | "card" | "mixed";
export type ExpensePaymentType = "cash" | "card" | "transfer" | "other";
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

export type HeroButton =
  | { label: string; kind: "category"; target: string; variant?: "primary" | "secondary" }
  | { label: string; kind: "phone"; variant?: "primary" | "secondary" }
  | { label: string; kind: "link"; href: string; variant?: "primary" | "secondary" };

export interface RestaurantHero {
  eyebrow: string;
  footer: string;
  backgroundImage?: string;
  buttons: HeroButton[];
}

export interface RestaurantPublic {
  id?: string;
  slug: string;
  name: string;
  logo: string;
  logoAlt: string;
  heroVideo: string;
  contact: {
    phone: string;
  };
  landing: {
    heading: string;
  };
  hero: RestaurantHero;
  pageTitles: {
    customer: string;
    admin: string;
  };
  metaDescription: string;
  orderingEnabled: boolean;
  secureOrdering: boolean;
  tableTokenDurationMinutes: number;
  tables: string[];
}

export interface RestaurantConfig {
  restaurant: RestaurantPublic;
  categories: Category[];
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
  nutrition: ProductNutrition;
  options?: OptionGroup[];
  stockState?: StockState | null;
  availability?: ProductAvailability | null;
}

export interface ProductNutrition {
  calories: number;
  protein: number;
  fat: number;
  carbohydrates: number;
  fiber: number;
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
  staff_name?: string | null;
}

export interface Order {
  id: string;
  table_no: string;
  order_type: OrderType;
  parent_order_id?: string | null;
  has_new_additional?: boolean;
  additional_order_ids?: string[];
  items: OrderItem[];
  pending_additional_items: OrderItem[] | null;
  pending_previous_status?: OrderStatus | null;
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

export interface DailySession {
  id: string;
  day_date: string;
  opened_at: string;
  closed_at: string | null;
  note?: string | null;
}

export interface Expense {
  id: string;
  day_date: string;
  category: string;
  description: string;
  amount: number;
  payment_type: ExpensePaymentType;
  staff_name?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ExpenseCategory {
  id: string;
  name: string;
  created_at: string;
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

export interface StockItem {
  id: string;
  name: string;
  category: string;
  unit: string;
  quantity: number;
  order_quantity: number;
  minimum_quantity: number;
  created_at: string;
  updated_at: string;
}

export interface StockCategory {
  id: string;
  name: string;
  created_at: string;
}

export interface PushSubscriptionRecord {
  id: string;
  endpoint: string;
  keys: { p256dh?: string; auth?: string; type?: "web" | "expo" };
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
  daily_sessions: DailySession[];
  expenses: Expense[];
  expense_categories: ExpenseCategory[];
  products: Product[];
  table_groups: TableGroup[];
  product_availability: ProductAvailability[];
  stock_items: StockItem[];
  stock_categories: StockCategory[];
  push_subscriptions: PushSubscriptionRecord[];
}
