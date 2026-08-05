export type StaffRole = 'admin' | 'garson' | 'kasiyer' | 'mutfak' | 'bar';
export type OrderStatus = 'new' | 'approved' | 'ready' | 'served' | 'paid' | 'completed' | 'cancelled';
export type ExpensePaymentType = 'cash' | 'card' | 'transfer' | 'other';
export type PaymentType = 'cash' | 'card';
export type Station = 'kitchen' | 'bar' | null;
export type StockState = 'in_stock' | 'low' | 'out';
export type AvailabilityMode = 'today' | 'forever' | 'until' | null;

export type MobileUser = {
  id: string;
  name: string;
  role: StaffRole;
  restaurantSlug: string;
};

export type MobileSession = {
  token: string;
  expiresAt: number;
  user: MobileUser;
};

export type OrderItem = {
  id: string;
  productId: string;
  name: string;
  price: number;
  qty: number;
  category?: string;
  flag?: string | null;
  station?: Station;
};

export type Payment = {
  type: PaymentType;
  amount: number;
  at: string;
  staff_name?: string | null;
};

export type Order = {
  id: string;
  table_no: string;
  order_type: 'primary' | 'additional';
  parent_order_id?: string | null;
  status: OrderStatus;
  items: OrderItem[];
  pending_additional_items?: OrderItem[] | null;
  pending_previous_status?: OrderStatus | null;
  payments: Payment[];
  payment_type?: PaymentType | null;
  total: number;
  note?: string;
  has_new_additional?: boolean;
  created_at: string;
  updated_at: string;
};

export type StockItem = {
  id: string;
  name: string;
  category: string;
  unit: string;
  quantity: number;
  order_quantity: number;
  minimum_quantity: number;
  created_at: string;
  updated_at: string;
};

export type Expense = {
  id: string;
  day_date: string;
  category: string;
  description: string;
  amount: number;
  payment_type: ExpensePaymentType;
  staff_name?: string | null;
  created_at: string;
  updated_at: string;
};

export type ExpenseCategory = { id: string; name: string; created_at: string };
export type StockCategory = { id: string; name: string; created_at: string };

export type OperationLog = {
  id: string;
  action_type: string;
  table_no?: string | null;
  amount?: number | null;
  staff_name?: string | null;
  meta?: Record<string, unknown> | null;
  created_at: string;
};

export type StaffMember = {
  id: string;
  name: string;
  password?: string;
  role: StaffRole;
};

export type DayClosure = {
  id: string;
  day_date: string;
  closed_at: string;
};

export type RestaurantConfig = {
  restaurant: {
    id?: string;
    slug: string;
    name: string;
    logo: string;
    logoAlt?: string;
    heroVideo?: string;
    contact?: { phone: string };
    phone?: string;
    landing?: { heading: string };
    hero?: { eyebrow: string; footer: string; backgroundImage?: string; buttons: unknown[] };
    pageTitles?: { customer: string; admin: string };
    metaDescription?: string;
    orderingEnabled: boolean;
    secureOrdering: boolean;
    tableTokenDurationMinutes?: number;
    tables?: string[];
  };
  categories?: { id: string; label: string; image: string; dark?: boolean }[];
};

export type RestaurantSettings = { id: string; total_tables: number };

export type Product = {
  id: string;
  name: string;
  category: string;
  description: string;
  price: number;
  image: string;
  station: Station;
  subcategory?: string;
  nutrition: { calories: number; protein: number; fat: number; carbohydrates: number; fiber: number };
  options?: unknown;
  stockState?: StockState | null;
  availability?: ProductAvailability | null;
};

export type ProductAvailability = {
  id: string;
  product_key: string;
  disabled: boolean;
  disabled_mode: AvailabilityMode;
  disabled_until: string | null;
  stock_state: StockState | null;
  updated_at: string;
};

export type TableGroup = { id: string; master_table_no: string; member_tables: string[]; created_at: string };
