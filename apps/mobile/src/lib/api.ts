import type { DayClosure, Expense, ExpenseCategory, ExpensePaymentType, OperationLog, Order, OrderStatus, PaymentType, Product, ProductAvailability, RestaurantConfig, RestaurantSettings, StaffMember, StockCategory, StockItem, TableGroup } from '@/lib/types';

const baseUrl = (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000').replace(/\/$/, '');
let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
  return () => {
    if (unauthorizedHandler === handler) unauthorizedHandler = null;
  };
}

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function request<T>(path: string, token: string | null, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (init.body && typeof init.body === 'string') headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const response = await fetch(`${baseUrl}${path}`, { ...init, headers });
  const payload = (await response.json().catch(() => ({}))) as { error?: string } & T;
  if (!response.ok) {
    if (response.status === 401) unauthorizedHandler?.();
    throw new ApiError(payload.error ?? 'İstek tamamlanamadı.', response.status);
  }
  return payload;
}

export async function loginMobile(restaurantSlug: string, name: string, password: string) {
  return request<{ token: string; expiresAt: number; user: import('@/lib/types').MobileUser }>('/api/auth/mobile', null, {
    method: 'POST',
    body: JSON.stringify({ restaurantSlug, name, password }),
  });
}

export async function validateSession(token: string) {
  const result = await request<{ user: import('@/lib/types').MobileUser | null }>('/api/auth/me', token);
  return result.user;
}

export function fetchOrders(token: string, restaurantSlug: string, options: { station?: 'kitchen' | 'bar'; active?: boolean; startIso?: string; endIso?: string } = {}) {
  const params = new URLSearchParams({ active: '1', restaurant: restaurantSlug });
  if (options.active === false) params.delete('active');
  if (options.station) params.set('station', options.station);
  if (options.startIso) params.set('startIso', options.startIso);
  if (options.endIso) params.set('endIso', options.endIso);
  return request<{ orders: Order[] }>(`/api/orders?${params.toString()}`, token);
}

export function updateOrderStatus(token: string, orderId: string, status: OrderStatus) {
  return request<{ order: Order }>(`/api/orders/${encodeURIComponent(orderId)}`, token, { method: 'PATCH', body: JSON.stringify({ status }) });
}

export function mutateOrderItem(token: string, orderId: string, itemId: string, action: 'inc' | 'dec' | 'delete' | 'flag', flag?: 'ikram' | 'iptal' | 'zayi' | null) {
  return request<{ order: Order }>(`/api/orders/${encodeURIComponent(orderId)}/items`, token, { method: 'PATCH', body: JSON.stringify({ itemId, action, flag }) });
}

export function updateOrderNote(token: string, orderId: string, note: string | null) {
  return request<{ order: Order }>(`/api/orders/${encodeURIComponent(orderId)}`, token, { method: 'PATCH', body: JSON.stringify({ note }) });
}

export function cancelPendingOrder(token: string, orderId: string) {
  return request<{ order: Order }>(`/api/orders/${encodeURIComponent(orderId)}`, token, { method: 'PATCH', body: JSON.stringify({ cancelPending: true }) });
}

export function recordPayment(token: string, orderId: string, type: PaymentType, amount: number) {
  return request<{ order: Order }>(`/api/orders/${encodeURIComponent(orderId)}`, token, { method: 'PATCH', body: JSON.stringify({ payment: { type, amount } }) });
}

export function undoPayment(token: string, orderId: string) {
  return request<{ order: Order }>(`/api/orders/${encodeURIComponent(orderId)}`, token, { method: 'PATCH', body: JSON.stringify({ undoPayment: true }) });
}

export function fetchTableGroups(token: string, restaurantSlug: string) {
  return request<{ groups: TableGroup[] }>(`/api/table-groups?restaurant=${encodeURIComponent(restaurantSlug)}`, token);
}

export function createTableGroup(token: string, restaurantSlug: string, member_tables: string[]) {
  return request<{ group: TableGroup }>('/api/table-groups', token, { method: 'POST', body: JSON.stringify({ restaurantSlug, member_tables }) });
}

export function deleteTableGroup(token: string, restaurantSlug: string, id: string) {
  return request<{ group: TableGroup }>(`/api/table-groups?id=${encodeURIComponent(id)}&restaurant=${encodeURIComponent(restaurantSlug)}`, token, { method: 'DELETE' });
}

export function moveTable(token: string, restaurantSlug: string, from_table_no: string, to_table_no: string) {
  return request<{ ok: true }>('/api/tables/move', token, { method: 'POST', body: JSON.stringify({ restaurantSlug, from_table_no, to_table_no }) });
}

export function addTableItems(token: string, restaurantSlug: string, table_no: string, items: Order['items']) {
  return request<{ order: Order }>('/api/table-items', token, { method: 'POST', body: JSON.stringify({ restaurantSlug, table_no, items }) });
}

export function fetchStock(token: string, restaurantSlug: string) {
  return request<{ stockItems: StockItem[] }>(`/api/stock?restaurant=${encodeURIComponent(restaurantSlug)}`, token);
}

export function saveStockItem(token: string, restaurantSlug: string, item: Partial<StockItem> & Pick<StockItem, 'name'>) {
  return request<{ stockItem: StockItem }>('/api/stock', token, { method: item.id ? 'PATCH' : 'POST', body: JSON.stringify({ ...item, restaurantSlug }) });
}

export function deleteStockItem(token: string, restaurantSlug: string, id: string) {
  return request<{ ok: true }>(`/api/stock?id=${encodeURIComponent(id)}&restaurant=${encodeURIComponent(restaurantSlug)}`, token, { method: 'DELETE' });
}

export function fetchStockCategories(token: string, restaurantSlug: string) {
  return request<{ categories: StockCategory[] }>(`/api/stock/categories?restaurant=${encodeURIComponent(restaurantSlug)}`, token);
}

export function createStockCategory(token: string, restaurantSlug: string, name: string) {
  return request<{ category: StockCategory }>('/api/stock/categories', token, { method: 'POST', body: JSON.stringify({ name, restaurantSlug }) });
}

export function fetchExpenses(token: string, restaurantSlug: string, range?: { startIso?: string; endIso?: string }) {
  const params = new URLSearchParams({ restaurant: restaurantSlug });
  if (range?.startIso) params.set('startIso', range.startIso);
  if (range?.endIso) params.set('endIso', range.endIso);
  return request<{ expenses: Expense[] }>(`/api/expenses?${params.toString()}`, token);
}

export function createExpense(token: string, restaurantSlug: string, data: { date: string; category: string; description: string; amount: number; payment_type: ExpensePaymentType }) {
  return request<{ expense: Expense }>('/api/expenses', token, { method: 'POST', body: JSON.stringify({ ...data, restaurantSlug }) });
}

export function deleteExpense(token: string, restaurantSlug: string, id: string) {
  return request<{ ok: true }>(`/api/expenses?id=${encodeURIComponent(id)}&restaurant=${encodeURIComponent(restaurantSlug)}`, token, { method: 'DELETE' });
}

export function updateExpense(token: string, restaurantSlug: string, id: string, data: { category: string; description: string; amount: number; payment_type: ExpensePaymentType }) {
  return request<{ expense: Expense }>(`/api/expenses?id=${encodeURIComponent(id)}&restaurant=${encodeURIComponent(restaurantSlug)}`, token, { method: 'PATCH', body: JSON.stringify({ ...data, restaurantSlug }) });
}

export function fetchExpenseCategories(token: string, restaurantSlug: string) {
  return request<{ categories: ExpenseCategory[] }>(`/api/expense-categories?restaurant=${encodeURIComponent(restaurantSlug)}`, token);
}

export function createExpenseCategory(token: string, restaurantSlug: string, name: string) {
  return request<{ category: ExpenseCategory }>('/api/expense-categories', token, { method: 'POST', body: JSON.stringify({ name, restaurantSlug }) });
}

export type ParsedExpenseDraft = {
  vendor: string;
  date: string;
  currency: string;
  receipt_total: number;
  confidence: number;
  items: { description: string; quantity: number; unit: string; unit_price: number; amount: number; category: string; note: string }[];
};

export function parseExpense(token: string, restaurantSlug: string, options: { text?: string; file?: { uri: string; name: string; type: string } }) {
  const form = new FormData();
  form.append('restaurantSlug', restaurantSlug);
  if (options.text?.trim()) form.append('text', options.text.trim());
  if (options.file) form.append('file', options.file as unknown as Blob);
  return request<{ draft: ParsedExpenseDraft }>('/api/expenses/parse', token, { method: 'POST', body: form as unknown as BodyInit });
}

export function createExpensesBatch(token: string, restaurantSlug: string, expenses: { date: string; category: string; description: string; amount: number; payment_type: ExpensePaymentType }[]) {
  return request<{ expenses: Expense[] }>('/api/expenses/batch', token, { method: 'POST', body: JSON.stringify({ restaurantSlug, expenses }) });
}

export function fetchLogs(token: string, restaurantSlug: string) {
  return request<{ logs: OperationLog[] }>(`/api/logs?restaurant=${encodeURIComponent(restaurantSlug)}`, token);
}

export function fetchStaff(token: string, restaurantSlug: string) {
  return request<{ staff: StaffMember[] }>(`/api/staff?restaurant=${encodeURIComponent(restaurantSlug)}`, token);
}

export function createStaff(token: string, restaurantSlug: string, data: { name: string; password: string; role: StaffMember['role'] }) {
  return request<{ member: StaffMember }>('/api/staff', token, { method: 'POST', body: JSON.stringify({ ...data, restaurantSlug }) });
}

export function deleteStaff(token: string, restaurantSlug: string, id: string) {
  return request<{ ok: true }>(`/api/staff?id=${encodeURIComponent(id)}&restaurant=${encodeURIComponent(restaurantSlug)}`, token, { method: 'DELETE' });
}

export function fetchDayClosure(token: string, restaurantSlug: string, date: string) {
  return request<{ closure: DayClosure | null }>(`/api/day-closures?restaurant=${encodeURIComponent(restaurantSlug)}&date=${encodeURIComponent(date)}`, token);
}

export function closeDay(token: string, restaurantSlug: string, date: string) {
  return request<{ closure: DayClosure }>('/api/day-closures', token, { method: 'POST', body: JSON.stringify({ restaurantSlug, date }) });
}

export function reopenDay(token: string, restaurantSlug: string, date: string) {
  return request<{ ok: true }>(`/api/day-closures?restaurant=${encodeURIComponent(restaurantSlug)}&date=${encodeURIComponent(date)}`, token, { method: 'DELETE' });
}

export function fetchRestaurant(token: string, restaurantSlug: string) {
  return request<RestaurantConfig>(`/api/restaurant?restaurant=${encodeURIComponent(restaurantSlug)}`, token);
}

export function fetchSettings(token: string, restaurantSlug: string) {
  return request<{ settings: RestaurantSettings }>(`/api/settings?restaurant=${encodeURIComponent(restaurantSlug)}`, token);
}

export function updateSettings(token: string, restaurantSlug: string, total_tables: number) {
  return request<{ settings: RestaurantSettings }>('/api/settings', token, { method: 'PATCH', body: JSON.stringify({ restaurantSlug, total_tables }) });
}

export function changePassword(token: string, restaurantSlug: string, currentPassword: string, newPassword: string, confirmPassword: string) {
  return request<{ ok: true }>('/api/auth/password', token, { method: 'PATCH', body: JSON.stringify({ restaurantSlug, currentPassword, newPassword, confirmPassword }) });
}

export function updateRestaurant(token: string, restaurantSlug: string, data: { name?: string; logo?: string; logoAlt?: string; phone?: string; landingHeading?: string; metaDescription?: string; orderingEnabled?: boolean; secureOrdering?: boolean; tableTokenDurationMinutes?: number }) {
  return request<RestaurantConfig>(`/api/restaurant?restaurant=${encodeURIComponent(restaurantSlug)}`, token, { method: 'PATCH', body: JSON.stringify(data) });
}

export function fetchProducts(token: string, restaurantSlug: string) {
  return request<{ products: Product[] }>(`/api/products?restaurant=${encodeURIComponent(restaurantSlug)}`, token);
}

export function saveProduct(token: string, restaurantSlug: string, product: Product) {
  return request<{ product: Product }>('/api/products', token, { method: product.id ? 'PATCH' : 'POST', body: JSON.stringify({ ...product, restaurantSlug }) });
}

export function deleteProduct(token: string, restaurantSlug: string, id: string) {
  return request<{ product: Product }>(`/api/products?id=${encodeURIComponent(id)}&restaurant=${encodeURIComponent(restaurantSlug)}`, token, { method: 'DELETE' });
}

export function updateProductAvailability(token: string, restaurantSlug: string, data: { product_key: string; disabled?: boolean; disabled_mode?: 'today' | 'forever' | 'until' | null; disabled_until?: string | null; stock_state?: 'in_stock' | 'low' | 'out' | null }) {
  return request<{ availability: ProductAvailability }>('/api/product-availability', token, { method: 'PATCH', body: JSON.stringify({ restaurantSlug, ...data }) });
}

export function clearProductAvailability(token: string, restaurantSlug: string, productKey: string) {
  return request<{ ok: true }>(`/api/product-availability?product_key=${encodeURIComponent(productKey)}&restaurant=${encodeURIComponent(restaurantSlug)}`, token, { method: 'DELETE' });
}

export function fetchTableKeys(token: string, restaurantSlug: string) {
  return request<{ keys: Record<string, string> }>(`/api/table-keys?restaurant=${encodeURIComponent(restaurantSlug)}`, token);
}

export function updateTableKeys(token: string, restaurantSlug: string, keys: Record<string, string>) {
  return request<{ keys: Record<string, string> }>('/api/table-keys', token, { method: 'PATCH', body: JSON.stringify({ restaurantSlug, keys }) });
}

export function uploadMenuImage(token: string, restaurantSlug: string, file: { uri: string; name: string; type: string }) {
  const form = new FormData();
  form.append('restaurantSlug', restaurantSlug);
  form.append('file', file as unknown as Blob);
  return request<{ url: string }>('/api/uploads/menu-image', token, { method: 'POST', body: form as unknown as BodyInit });
}

export function registerPushToken(token: string, restaurantSlug: string, endpoint: string) {
  return request('/api/push-subscriptions', token, { method: 'POST', body: JSON.stringify({ restaurantSlug, endpoint, keys: { type: 'expo' }, userAgent: 'NFCTurkey Mobile' }) });
}

export function currency(value: number) {
  return `${Number(value).toLocaleString('tr-TR', { maximumFractionDigits: 2 })} TL`;
}

export function shortDate(value: string) {
  return new Date(value).toLocaleString('tr-TR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}
