import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { AppScreen, Card, EmptyState, ErrorBanner, Field, LoadingRow, PrimaryButton, ScreenHeader, StatusBadge, StatusPicker } from '@/components/mobile-ui';
import { Colors, Spacing } from '@/constants/theme';
import { ApiError, cancelPendingOrder, currency, fetchOrders, mutateOrderItem, recordPayment, shortDate, undoPayment, updateOrderNote, updateOrderStatus } from '@/lib/api';
import type { Order, OrderItem, OrderStatus, PaymentType } from '@/lib/types';
import { useAuth } from '@/providers/AuthProvider';

const itemFlags = [
  { value: 'ikram' as const, label: 'İkram' },
  { value: 'iptal' as const, label: 'İptal' },
  { value: 'zayi' as const, label: 'Zayi' },
];

export default function OrdersScreen() {
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const [expanded, setExpanded] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | OrderStatus>('all');
  const [sort, setSort] = useState<'newest' | 'oldest' | 'table'>('newest');
  const [noteOrder, setNoteOrder] = useState<Order | null>(null);
  const [note, setNote] = useState('');
  const [paymentOrder, setPaymentOrder] = useState<Order | null>(null);
  const [paymentType, setPaymentType] = useState<PaymentType>('cash');
  const [paymentAmount, setPaymentAmount] = useState('');
  const queryKey = ['mobile-orders', session?.user.restaurantSlug];
  const query = useQuery({ queryKey, enabled: Boolean(session), queryFn: () => fetchOrders(session!.token, session!.user.restaurantSlug) });

  const replaceOrder = (next: Order, previous?: { orders: Order[] }) => {
    queryClient.setQueryData<{ orders: Order[] }>(queryKey, (current) => {
      if (!current) return current;
      const exists = current.orders.some((order) => order.id === next.id);
      return { orders: exists ? current.orders.map((order) => order.id === next.id ? next : order) : [next, ...current.orders] };
    });
    if (previous && next.order_type === 'additional' && next.parent_order_id) {
      queryClient.setQueryData<{ orders: Order[] }>(queryKey, (current) => current ? {
        orders: current.orders.map((order) => order.id === next.parent_order_id ? previous.orders.find((old) => old.id === order.id) ?? order : order),
      } : current);
    }
  };

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: OrderStatus }) => updateOrderStatus(session!.token, id, status),
    onMutate: async ({ id, status }) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<{ orders: Order[] }>(queryKey);
      queryClient.setQueryData<{ orders: Order[] }>(queryKey, (current) => current ? { orders: current.orders.map((order) => order.id === id ? { ...order, status, updated_at: new Date().toISOString() } : order) } : current);
      return { previous };
    },
    onSuccess: ({ order }) => replaceOrder(order),
    onError: (_error, _variables, context) => { if (context?.previous) queryClient.setQueryData(queryKey, context.previous); },
    onSettled: () => { void queryClient.invalidateQueries({ queryKey, refetchType: 'none' }); },
  });

  const itemMutation = useMutation({
    mutationFn: ({ orderId, itemId, action, flag }: { orderId: string; itemId: string; action: 'inc' | 'dec' | 'delete' | 'flag'; flag?: 'ikram' | 'iptal' | 'zayi' | null }) => mutateOrderItem(session!.token, orderId, itemId, action, flag),
    onMutate: async ({ orderId, itemId, action, flag }) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<{ orders: Order[] }>(queryKey);
      queryClient.setQueryData<{ orders: Order[] }>(queryKey, (current) => current ? { orders: current.orders.map((order) => order.id !== orderId ? order : { ...order, items: updateItems(order.items, itemId, action, flag), total: updateTotal(order, itemId, action), updated_at: new Date().toISOString() }) } : current);
      return { previous };
    },
    onSuccess: ({ order }, _variables, context) => replaceOrder(order, context?.previous),
    onError: (_error, _variables, context) => { if (context?.previous) queryClient.setQueryData(queryKey, context.previous); },
    onSettled: () => { void queryClient.invalidateQueries({ queryKey, refetchType: 'none' }); },
  });

  const noteMutation = useMutation({
    mutationFn: ({ id, value }: { id: string; value: string | null }) => updateOrderNote(session!.token, id, value),
    onMutate: async ({ id, value }) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<{ orders: Order[] }>(queryKey);
      queryClient.setQueryData<{ orders: Order[] }>(queryKey, (current) => current ? { orders: current.orders.map((order) => order.id === id ? { ...order, note: value ?? undefined, updated_at: new Date().toISOString() } : order) } : current);
      return { previous };
    },
    onSuccess: ({ order }) => replaceOrder(order),
    onError: (_error, _variables, context) => { if (context?.previous) queryClient.setQueryData(queryKey, context.previous); },
    onSettled: () => { void queryClient.invalidateQueries({ queryKey, refetchType: 'none' }); },
  });

  const pendingMutation = useMutation({
    mutationFn: ({ id, cancel }: { id: string; cancel: boolean }) => cancel ? cancelPendingOrder(session!.token, id) : updateOrderStatus(session!.token, id, 'approved'),
    onSuccess: ({ order }) => replaceOrder(order),
    onSettled: () => { void queryClient.invalidateQueries({ queryKey, refetchType: 'none' }); },
  });

  const paymentMutation = useMutation({
    mutationFn: ({ id, type, amount }: { id: string; type: PaymentType; amount: number }) => recordPayment(session!.token, id, type, amount),
    onMutate: async ({ id, type, amount }) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<{ orders: Order[] }>(queryKey);
      queryClient.setQueryData<{ orders: Order[] }>(queryKey, (current) => current ? { orders: current.orders.map((order) => order.id !== id ? order : optimisticPayment(order, type, amount)) } : current);
      return { previous };
    },
    onSuccess: ({ order }) => { replaceOrder(order); setPaymentOrder(null); },
    onError: (_error, _variables, context) => { if (context?.previous) queryClient.setQueryData(queryKey, context.previous); },
    onSettled: () => { void queryClient.invalidateQueries({ queryKey, refetchType: 'none' }); },
  });

  const undoPaymentMutation = useMutation({
    mutationFn: (id: string) => undoPayment(session!.token, id),
    onSuccess: ({ order }) => replaceOrder(order),
    onSettled: () => { void queryClient.invalidateQueries({ queryKey, refetchType: 'none' }); },
  });

  if (!session) return null;
  const orders = query.data?.orders ?? [];
  const visibleOrders = orders
    .filter((order) => filter === 'all' || order.status === filter)
    .sort((left, right) => sort === 'table' ? left.table_no.localeCompare(right.table_no, 'tr', { numeric: true }) : sort === 'oldest' ? left.created_at.localeCompare(right.created_at) : right.created_at.localeCompare(left.created_at));
  const canEditItems = session.user.role !== 'mutfak' && session.user.role !== 'bar';
  const openPayment = (order: Order) => { setPaymentOrder(order); setPaymentType('cash'); setPaymentAmount(String(remaining(order))); };
  const saveNote = () => { if (!noteOrder) return; noteMutation.mutate({ id: noteOrder.id, value: note.trim() || null }); setNoteOrder(null); };
  const savePayment = () => { if (!paymentOrder) return; const amount = Number(paymentAmount.replace(',', '.')); if (Number.isFinite(amount) && amount > 0) paymentMutation.mutate({ id: paymentOrder.id, type: paymentType, amount }); };

  return (
    <AppScreen refreshing={query.isFetching && Boolean(query.data)}>
      <ScreenHeader eyebrow="Operasyon" title="Siparişler" subtitle="Masa siparişlerini, ek siparişleri ve ödemeleri yönetin." />
      <View style={styles.chips}>{['all', 'new', 'approved', 'ready', 'served', 'paid'].map((value) => <Pressable key={value} onPress={() => setFilter(value as typeof filter)} style={[styles.chip, filter === value && styles.activeChip]}><Text style={[styles.chipText, filter === value && styles.activeChipText]}>{statusFilterLabel(value as typeof filter)}</Text></Pressable>)}</View>
      <View style={styles.sortRow}><Text style={styles.muted}>{visibleOrders.length} sipariş</Text>{['newest', 'oldest', 'table'].map((value) => <Pressable key={value} onPress={() => setSort(value as typeof sort)}><Text style={[styles.sortText, sort === value && styles.sortActive]}>{sortLabel(value as typeof sort)}</Text></Pressable>)}</View>
      {query.isPending ? <LoadingRow /> : null}
      {query.error ? <ErrorBanner message={query.error instanceof ApiError ? query.error.message : 'Siparişler alınamadı.'} /> : null}
      {statusMutation.error || itemMutation.error || noteMutation.error || paymentMutation.error || pendingMutation.error ? <ErrorBanner message="İşlem sunucuya kaydedilemedi; ekran eski durumuna döndürüldü." /> : null}
      {visibleOrders.map((order) => <OrderCard key={order.id} order={order} expanded={expanded === order.id} canEditItems={canEditItems} onToggle={() => setExpanded((value) => value === order.id ? null : order.id)} onStatus={(status) => statusMutation.mutate({ id: order.id, status })} onItem={(itemId, action, flag) => itemMutation.mutate({ orderId: order.id, itemId, action, flag })} onNote={() => { setNoteOrder(order); setNote(order.note ?? ''); }} onPayment={() => openPayment(order)} onUndoPayment={() => undoPaymentMutation.mutate(order.id)} onPending={(cancel) => pendingMutation.mutate({ id: order.id, cancel })} />)}
      {!query.isPending && visibleOrders.length === 0 ? <EmptyState label="Bu filtrede aktif sipariş yok." /> : null}
      <Modal visible={Boolean(noteOrder)} transparent animationType="slide" onRequestClose={() => setNoteOrder(null)}><View style={styles.modalBackdrop}><View style={styles.modal}><Text style={styles.modalTitle}>Sipariş Notu</Text><Field label="Mutfak ve servis notu" value={note} onChangeText={setNote} multiline placeholder="İnce hamur, extra peynir..." /><View style={styles.modalActions}><PrimaryButton label="Vazgeç" secondary onPress={() => setNoteOrder(null)} /><PrimaryButton label="Kaydet" onPress={saveNote} /></View></View></View></Modal>
      <Modal visible={Boolean(paymentOrder)} transparent animationType="slide" onRequestClose={() => setPaymentOrder(null)}><View style={styles.modalBackdrop}><View style={styles.modal}><Text style={styles.modalTitle}>Ödeme Al</Text><Text style={styles.muted}>Masa {paymentOrder?.table_no} · Kalan {currency(paymentOrder ? remaining(paymentOrder) : 0)}</Text><Field label="Tutar" value={paymentAmount} onChangeText={setPaymentAmount} keyboardType="decimal-pad" /><View style={styles.chips}>{(['cash', 'card'] as PaymentType[]).map((value) => <Pressable key={value} onPress={() => setPaymentType(value)} style={[styles.chip, paymentType === value && styles.activeChip]}><Text style={[styles.chipText, paymentType === value && styles.activeChipText]}>{value === 'cash' ? 'Nakit' : 'Kart'}</Text></Pressable>)}</View><View style={styles.modalActions}><PrimaryButton label="Vazgeç" secondary onPress={() => setPaymentOrder(null)} /><PrimaryButton label="Ödemeyi Kaydet" onPress={savePayment} /></View></View></View></Modal>
    </AppScreen>
  );
}

function OrderCard({ order, expanded, canEditItems, onToggle, onStatus, onItem, onNote, onPayment, onUndoPayment, onPending }: { order: Order; expanded: boolean; canEditItems: boolean; onToggle: () => void; onStatus: (status: OrderStatus) => void; onItem: (itemId: string, action: 'inc' | 'dec' | 'delete' | 'flag', flag?: 'ikram' | 'iptal' | 'zayi' | null) => void; onNote: () => void; onPayment: () => void; onUndoPayment: () => void; onPending: (cancel: boolean) => void }) {
  const paid = order.payments.reduce((sum, payment) => sum + Number(payment.amount), 0);
  const pending = order.pending_additional_items ?? [];
  return <Card style={[styles.orderCard, order.status === 'new' && styles.newCard, order.order_type === 'additional' && styles.additionalCard]}>
    <Pressable onPress={onToggle} style={styles.orderHeader}><View style={styles.orderTitle}><Text style={styles.table}>Masa {order.table_no}</Text><Text style={styles.meta}>{shortDate(order.created_at)} · {order.items.reduce((sum, item) => sum + item.qty, 0)} ürün{order.order_type === 'additional' ? ' · Ek Sipariş' : ''}</Text></View><StatusBadge status={order.status} /></Pressable>
    <View style={styles.totalRow}><Text style={styles.total}>{currency(order.total)}</Text><Text style={styles.muted}>{paid > 0 ? `${currency(paid)} alındı` : 'Ödeme yok'}</Text></View>
    {order.note ? <Text style={styles.note}>Not: {order.note}</Text> : null}
    {expanded ? <View style={styles.items}>{order.items.map((item) => <ItemRow key={item.id} item={item} canEdit={canEditItems} onAction={(action, flag) => onItem(item.id, action, flag)} />)}</View> : <Text style={styles.preview}>{order.items.slice(0, 3).map((item) => `${item.qty} × ${item.name}`).join(' · ')}{order.items.length > 3 ? ` · +${order.items.length - 3}` : ''}</Text>}
    {pending.length ? <View style={styles.pending}><Text style={styles.pendingTitle}>Onay bekleyen ek sipariş</Text>{pending.map((item) => <Text key={item.id} style={styles.pendingItem}>{item.qty > 0 ? '+' : ''}{item.qty} × {item.name}</Text>)}<View style={styles.actionRow}><PrimaryButton label="Ek Siparişi Onayla" onPress={() => onPending(false)} /><PrimaryButton label="İptal" secondary onPress={() => onPending(true)} /></View></View> : null}
    <View style={styles.actionRow}><PrimaryButton label={order.note ? 'Notu düzenle' : 'Sipariş notu'} secondary onPress={onNote} />{canEditItems ? <PrimaryButton label="Ödeme al" secondary onPress={onPayment} /> : null}{paid > 0 ? <PrimaryButton label="Son ödemeyi geri al" secondary onPress={onUndoPayment} /> : null}</View>
    <StatusPicker value={order.status} onChange={onStatus} />
  </Card>;
}

function ItemRow({ item, canEdit, onAction }: { item: OrderItem; canEdit: boolean; onAction: (action: 'inc' | 'dec' | 'delete' | 'flag', flag?: 'ikram' | 'iptal' | 'zayi' | null) => void }) {
  return <View style={styles.itemRow}><View style={styles.itemCopy}><Text style={styles.itemName}>{item.qty} × {item.name}</Text>{item.flag ? <Text style={styles.flag}>{item.flag.toUpperCase()}</Text> : null}</View>{canEdit ? <View style={styles.itemActions}><Pressable onPress={() => onAction('dec')} style={styles.smallButton}><Text>−</Text></Pressable><Pressable onPress={() => onAction('inc')} style={styles.smallButton}><Text>+</Text></Pressable><Pressable onPress={() => onAction('delete')} style={[styles.smallButton, styles.dangerButton]}><Text>Sil</Text></Pressable>{itemFlags.map((flag) => <Pressable key={flag.value} onPress={() => onAction('flag', item.flag === flag.value ? null : flag.value)}><Text style={styles.actionText}>{flag.label}</Text></Pressable>)}</View> : null}</View>;
}

function updateItems(items: OrderItem[], itemId: string, action: 'inc' | 'dec' | 'delete' | 'flag', flag?: 'ikram' | 'iptal' | 'zayi' | null) {
  const next = items.map((item) => ({ ...item }));
  const index = next.findIndex((item) => item.id === itemId);
  if (index < 0) return next;
  if (action === 'inc') next[index].qty += 1;
  if (action === 'dec') next[index].qty > 1 ? next[index].qty -= 1 : next.splice(index, 1);
  if (action === 'delete') next.splice(index, 1);
  if (action === 'flag') next[index].flag = flag;
  return next;
}

function updateTotal(order: Order, itemId: string, action: 'inc' | 'dec' | 'delete' | 'flag') {
  const item = order.items.find((row) => row.id === itemId);
  if (!item || action === 'flag') return order.total;
  const delta = action === 'inc' ? item.price : action === 'dec' ? -item.price : -item.price * item.qty;
  return Math.max(0, Number((order.total + delta).toFixed(2)));
}

function optimisticPayment(order: Order, type: PaymentType, amount: number): Order {
  const payment = { type, amount, at: new Date().toISOString() };
  const paid = order.payments.reduce((sum, row) => sum + Number(row.amount), 0) + amount;
  return { ...order, payments: [...order.payments, payment], status: paid >= Number(order.total) ? 'paid' : order.status, updated_at: payment.at };
}

function remaining(order: Order) { return Math.max(0, Number((Number(order.total) - order.payments.reduce((sum, payment) => sum + Number(payment.amount), 0)).toFixed(2))); }
function statusFilterLabel(value: 'all' | OrderStatus) { return value === 'all' ? 'Tümü' : value === 'new' ? 'Yeni' : value === 'approved' ? 'Hazırlanıyor' : value === 'ready' ? 'Hazır' : value === 'served' ? 'Servis edildi' : value === 'paid' ? 'Ödendi' : value; }
function sortLabel(value: 'newest' | 'oldest' | 'table') { return value === 'newest' ? 'Yeni' : value === 'oldest' ? 'Eski' : 'Masa'; }

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  chip: { backgroundColor: Colors.surfaceMuted, borderRadius: 999, paddingHorizontal: 11, paddingVertical: 8 },
  activeChip: { backgroundColor: Colors.primary },
  chipText: { color: Colors.text, fontSize: 11, fontWeight: '800' },
  activeChipText: { color: '#fff' },
  sortRow: { alignItems: 'center', flexDirection: 'row', gap: 14 },
  sortText: { color: Colors.textMuted, fontSize: 11, fontWeight: '800' },
  sortActive: { color: Colors.primary },
  orderCard: { gap: 10 },
  newCard: { borderColor: `${Colors.success}99`, borderWidth: 2, shadowColor: Colors.success, shadowOpacity: 0.2 },
  additionalCard: { borderColor: `${Colors.success}66`, borderWidth: 2 },
  orderHeader: { alignItems: 'flex-start', flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  orderTitle: { flex: 1, gap: 3 },
  table: { color: Colors.text, fontSize: 18, fontWeight: '800' },
  meta: { color: Colors.textMuted, fontSize: 12 },
  totalRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  total: { color: Colors.primary, fontSize: 19, fontWeight: '900' },
  muted: { color: Colors.textMuted, fontSize: 12 },
  note: { backgroundColor: '#fff7df', borderRadius: 8, color: Colors.warning, fontSize: 12, fontWeight: '700', padding: 8 },
  preview: { borderTopColor: Colors.border, borderTopWidth: 1, color: Colors.text, fontSize: 13, paddingTop: 9 },
  items: { borderTopColor: Colors.border, borderTopWidth: 1, gap: 8, paddingTop: 8 },
  itemRow: { alignItems: 'flex-start', flexDirection: 'row', gap: 8, justifyContent: 'space-between' },
  itemCopy: { flex: 1, gap: 3 },
  itemName: { color: Colors.text, fontSize: 14, fontWeight: '700' },
  flag: { color: Colors.danger, fontSize: 10, fontWeight: '900' },
  itemActions: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 5, justifyContent: 'flex-end' },
  smallButton: { backgroundColor: Colors.surfaceMuted, borderRadius: 7, minWidth: 28, paddingHorizontal: 8, paddingVertical: 6 },
  dangerButton: { backgroundColor: '#b3263d18' },
  actionText: { color: Colors.primary, fontSize: 10, fontWeight: '800', paddingHorizontal: 2, paddingVertical: 6 },
  pending: { backgroundColor: '#edf6df', borderRadius: 10, gap: 6, padding: 10 },
  pendingTitle: { color: Colors.success, fontSize: 12, fontWeight: '900' },
  pendingItem: { color: Colors.text, fontSize: 13, fontWeight: '700' },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  modalBackdrop: { backgroundColor: '#00000066', flex: 1, justifyContent: 'flex-end' },
  modal: { backgroundColor: Colors.background, borderTopLeftRadius: 22, borderTopRightRadius: 22, gap: Spacing.md, padding: Spacing.md, paddingBottom: 28 },
  modalTitle: { color: Colors.text, fontSize: 20, fontWeight: '900' },
  modalActions: { flexDirection: 'row', gap: 10 },
});
