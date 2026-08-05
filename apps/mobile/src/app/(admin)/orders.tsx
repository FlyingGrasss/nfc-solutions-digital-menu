import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Redirect } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { AppScreen, Card, EmptyState, ErrorBanner, Field, LoadingRow, PrimaryButton, ScreenHeader, StatusBadge, StatusPicker } from '@/components/mobile-ui';
import { Colors, Spacing } from '@/constants/theme';
import { ApiError, addTableItems, cancelPendingOrder, createTableGroup, currency, deleteTableGroup, fetchOrders, fetchProducts, fetchRestaurant, fetchSettings, fetchTableGroups, moveTable, mutateOrderItem, recordPayment, shortDate, undoPayment, updateOrderNote, updateOrderStatus } from '@/lib/api';
import type { Order, OrderItem, OrderStatus, PaymentType, Product, TableGroup } from '@/lib/types';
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
  const [mergeMode, setMergeMode] = useState(false);
  const [selectedTables, setSelectedTables] = useState<string[]>([]);
  const [addTable, setAddTable] = useState<string | null>(null);
  const [addProduct, setAddProduct] = useState<Product | null>(null);
  const [addQuantity, setAddQuantity] = useState('1');
  const [moveFrom, setMoveFrom] = useState<string | null>(null);
  const [moveTo, setMoveTo] = useState('');
  const [cancelTarget, setCancelTarget] = useState<Order | null>(null);
  const [undoTarget, setUndoTarget] = useState<{ order: Order; previous: OrderStatus } | null>(null);
  const queryKey = ['mobile-orders', session?.user.restaurantSlug];
  const query = useQuery({ queryKey, enabled: Boolean(session), refetchInterval: 15000, queryFn: () => fetchOrders(session!.token, session!.user.restaurantSlug) });
  const settingsQuery = useQuery({ queryKey: ['mobile-order-settings', session?.user.restaurantSlug], enabled: Boolean(session), queryFn: () => fetchSettings(session!.token, session!.user.restaurantSlug) });
  const restaurantQuery = useQuery({ queryKey: ['mobile-order-restaurant', session?.user.restaurantSlug], enabled: Boolean(session), queryFn: () => fetchRestaurant(session!.token, session!.user.restaurantSlug) });
  const groupsKey = ['mobile-table-groups', session?.user.restaurantSlug];
  const groupsQuery = useQuery({ queryKey: groupsKey, enabled: Boolean(session), queryFn: () => fetchTableGroups(session!.token, session!.user.restaurantSlug) });
  const productsQuery = useQuery({ queryKey: ['mobile-order-products', session?.user.restaurantSlug], enabled: Boolean(session), queryFn: () => fetchProducts(session!.token, session!.user.restaurantSlug) });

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

  const groupMutation = useMutation({
    mutationFn: (tables: string[]) => createTableGroup(session!.token, session!.user.restaurantSlug, tables),
    onSuccess: () => { setSelectedTables([]); setMergeMode(false); void queryClient.invalidateQueries({ queryKey: groupsKey }); },
  });
  const splitMutation = useMutation({
    mutationFn: (id: string) => deleteTableGroup(session!.token, session!.user.restaurantSlug, id),
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: groupsKey }); },
  });
  const moveMutation = useMutation({
    mutationFn: ({ from, to }: { from: string; to: string }) => moveTable(session!.token, session!.user.restaurantSlug, from, to),
    onSuccess: () => { setMoveFrom(null); setMoveTo(''); void queryClient.invalidateQueries({ queryKey }); },
  });
  const addMutation = useMutation({
    mutationFn: ({ table, item }: { table: string; item: OrderItem }) => addTableItems(session!.token, session!.user.restaurantSlug, table, [item]),
    onSuccess: () => { setAddTable(null); setAddProduct(null); setAddQuantity('1'); void queryClient.invalidateQueries({ queryKey }); },
  });

  if (!session) return <Redirect href="/login" />;
  if (!['admin', 'garson', 'kasiyer'].includes(session.user.role)) return <Redirect href={session.user.role === 'bar' || session.user.role === 'mutfak' ? '/kitchen' : '/dashboard'} />;
  const orders = query.data?.orders ?? [];
  const tableCount = settingsQuery.data?.settings.total_tables ?? restaurantQuery.data?.restaurant.tables?.length ?? 0;
  const tableNumbers = restaurantQuery.data?.restaurant.tables?.length ? restaurantQuery.data.restaurant.tables : Array.from({ length: tableCount }, (_, index) => String(index + 1));
  const groups = groupsQuery.data?.groups ?? [];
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
      {statusMutation.error || itemMutation.error || noteMutation.error || paymentMutation.error || pendingMutation.error || groupMutation.error || splitMutation.error || moveMutation.error || addMutation.error ? <ErrorBanner message="İşlem sunucuya kaydedilemedi; ekran eski durumuna döndürüldü." /> : null}
      <TableGrid tables={tableNumbers} orders={orders} groups={groups} mergeMode={mergeMode} selectedTables={selectedTables} onToggleMerge={() => { setMergeMode((value) => !value); setSelectedTables([]); }} onSelect={(table) => setSelectedTables((current) => current.includes(table) ? current.filter((value) => value !== table) : [...current, table])} onOpen={(table, order) => order ? setExpanded(order.id) : setAddTable(table)} onSplit={(id) => splitMutation.mutate(id)} onMerge={() => { if (selectedTables.length >= 2) groupMutation.mutate(selectedTables); }} />
      {undoTarget ? <Card style={styles.undoCard}><Text style={styles.undoText}>Masa {undoTarget.order.table_no} iptal edildi.</Text><PrimaryButton label="Geri al" secondary onPress={() => { statusMutation.mutate({ id: undoTarget.order.id, status: undoTarget.previous }); setUndoTarget(null); }} /></Card> : null}
      {visibleOrders.map((order) => <OrderCard key={order.id} order={order} expanded={expanded === order.id} canEditItems={canEditItems} onToggle={() => setExpanded((value) => value === order.id ? null : order.id)} onStatus={(status) => status === 'cancelled' ? setCancelTarget(order) : statusMutation.mutate({ id: order.id, status })} onItem={(itemId, action, flag) => itemMutation.mutate({ orderId: order.id, itemId, action, flag })} onNote={() => { setNoteOrder(order); setNote(order.note ?? ''); }} onPayment={() => openPayment(order)} onUndoPayment={() => undoPaymentMutation.mutate(order.id)} onPending={(cancel) => pendingMutation.mutate({ id: order.id, cancel })} onAdd={() => setAddTable(order.table_no)} onMove={() => { setMoveFrom(order.table_no); setMoveTo(''); }} onClose={() => statusMutation.mutate({ id: order.id, status: 'completed' })} />)}
      {!query.isPending && visibleOrders.length === 0 ? <EmptyState label="Bu filtrede aktif sipariş yok." /> : null}
      <Modal visible={Boolean(noteOrder)} transparent animationType="slide" onRequestClose={() => setNoteOrder(null)}><View style={styles.modalBackdrop}><View style={styles.modal}><Text style={styles.modalTitle}>Sipariş Notu</Text><Field label="Mutfak ve servis notu" value={note} onChangeText={setNote} multiline placeholder="İnce hamur, extra peynir..." /><View style={styles.modalActions}><PrimaryButton label="Vazgeç" secondary onPress={() => setNoteOrder(null)} /><PrimaryButton label="Kaydet" onPress={saveNote} /></View></View></View></Modal>
      <Modal visible={Boolean(paymentOrder)} transparent animationType="slide" onRequestClose={() => setPaymentOrder(null)}><View style={styles.modalBackdrop}><View style={styles.modal}><Text style={styles.modalTitle}>Ödeme Al</Text><Text style={styles.muted}>Masa {paymentOrder?.table_no} · Kalan {currency(paymentOrder ? remaining(paymentOrder) : 0)}</Text><Field label="Tutar" value={paymentAmount} onChangeText={setPaymentAmount} keyboardType="decimal-pad" /><View style={styles.chips}>{(['cash', 'card'] as PaymentType[]).map((value) => <Pressable key={value} onPress={() => setPaymentType(value)} style={[styles.chip, paymentType === value && styles.activeChip]}><Text style={[styles.chipText, paymentType === value && styles.activeChipText]}>{value === 'cash' ? 'Nakit' : 'Kart'}</Text></Pressable>)}</View><View style={styles.modalActions}><PrimaryButton label="Vazgeç" secondary onPress={() => setPaymentOrder(null)} /><PrimaryButton label="Ödemeyi Kaydet" onPress={savePayment} /></View></View></View></Modal>
      <Modal visible={Boolean(addTable)} transparent animationType="slide" onRequestClose={() => setAddTable(null)}><View style={styles.modalBackdrop}><View style={styles.modal}><Text style={styles.modalTitle}>Masa {addTable} · Servis ekle</Text><Text style={styles.muted}>Bir ürün seçin; temel ürün fiyatıyla yeni servis satırı eklenir.</Text><View style={styles.chips}>{(productsQuery.data?.products ?? []).slice(0, 30).map((product) => <Pressable key={product.id} onPress={() => setAddProduct(product)} style={[styles.chip, addProduct?.id === product.id && styles.activeChip]}><Text style={[styles.chipText, addProduct?.id === product.id && styles.activeChipText]}>{product.name}</Text></Pressable>)}</View><Field label="Adet" value={addQuantity} onChangeText={setAddQuantity} keyboardType="numeric" /><View style={styles.modalActions}><PrimaryButton label="Vazgeç" secondary onPress={() => setAddTable(null)} /><PrimaryButton label="Servisi ekle" onPress={() => { const quantity = Number(addQuantity); if (addTable && addProduct && Number.isInteger(quantity) && quantity > 0) addMutation.mutate({ table: addTable, item: { id: `mobile-item:${Date.now()}`, productId: addProduct.id, name: addProduct.name, category: addProduct.category, price: addProduct.price, qty: quantity, station: addProduct.station } }); }} disabled={!addProduct || addMutation.isPending} /></View></View></View></Modal>
      <Modal visible={Boolean(moveFrom)} transparent animationType="slide" onRequestClose={() => setMoveFrom(null)}><View style={styles.modalBackdrop}><View style={styles.modal}><Text style={styles.modalTitle}>Masayı taşı</Text><Text style={styles.muted}>Masa {moveFrom} üzerindeki açık fişleri hangi masaya taşıyalım?</Text><Field label="Hedef masa" value={moveTo} onChangeText={setMoveTo} keyboardType="numeric" placeholder="5" /><View style={styles.modalActions}><PrimaryButton label="Vazgeç" secondary onPress={() => setMoveFrom(null)} /><PrimaryButton label="Taşı" onPress={() => { if (moveFrom && moveTo.trim() && moveFrom !== moveTo.trim()) moveMutation.mutate({ from: moveFrom, to: moveTo.trim() }); }} /></View></View></View></Modal>
      <Modal visible={Boolean(cancelTarget)} transparent animationType="fade" onRequestClose={() => setCancelTarget(null)}><View style={styles.modalBackdrop}><View style={styles.modal}><Text style={styles.modalTitle}>Sipariş iptal edilsin mi?</Text><Text style={styles.muted}>Masa {cancelTarget?.table_no} siparişi iptal edilebilir; daha sonra geri alabilirsiniz.</Text><View style={styles.modalActions}><PrimaryButton label="Vazgeç" secondary onPress={() => setCancelTarget(null)} /><PrimaryButton label="İptal et" onPress={() => { if (cancelTarget) { setUndoTarget({ order: cancelTarget, previous: cancelTarget.status }); statusMutation.mutate({ id: cancelTarget.id, status: 'cancelled' }); } setCancelTarget(null); }} /></View></View></View></Modal>
    </AppScreen>
  );
}

function OrderCard({ order, expanded, canEditItems, onToggle, onStatus, onItem, onNote, onPayment, onUndoPayment, onPending, onAdd, onMove, onClose }: { order: Order; expanded: boolean; canEditItems: boolean; onToggle: () => void; onStatus: (status: OrderStatus) => void; onItem: (itemId: string, action: 'inc' | 'dec' | 'delete' | 'flag', flag?: 'ikram' | 'iptal' | 'zayi' | null) => void; onNote: () => void; onPayment: () => void; onUndoPayment: () => void; onPending: (cancel: boolean) => void; onAdd: () => void; onMove: () => void; onClose: () => void }) {
  const paid = order.payments.reduce((sum, payment) => sum + Number(payment.amount), 0);
  const pending = order.pending_additional_items ?? [];
  return <Card style={[styles.orderCard, order.status === 'new' && styles.newCard, order.order_type === 'additional' && styles.additionalCard]}>
    <Pressable onPress={onToggle} style={styles.orderHeader}><View style={styles.orderTitle}><Text style={styles.table}>Masa {order.table_no}</Text><Text style={styles.meta}>{shortDate(order.created_at)} · {order.items.reduce((sum, item) => sum + item.qty, 0)} ürün{order.order_type === 'additional' ? ' · Ek Sipariş' : ''}</Text></View><StatusBadge status={order.status} /></Pressable>
    <View style={styles.totalRow}><Text style={styles.total}>{currency(order.total)}</Text><Text style={styles.muted}>{paid > 0 ? `${currency(paid)} alındı` : 'Ödeme yok'}</Text></View>
    {order.note ? <Text style={styles.note}>Not: {order.note}</Text> : null}
    {expanded ? <View style={styles.items}>{order.items.map((item) => <ItemRow key={item.id} item={item} canEdit={canEditItems} onAction={(action, flag) => onItem(item.id, action, flag)} />)}</View> : <Text style={styles.preview}>{order.items.slice(0, 3).map((item) => `${item.qty} × ${item.name}`).join(' · ')}{order.items.length > 3 ? ` · +${order.items.length - 3}` : ''}</Text>}
    {pending.length ? <View style={styles.pending}><Text style={styles.pendingTitle}>Onay bekleyen ek sipariş</Text>{pending.map((item) => <Text key={item.id} style={styles.pendingItem}>{item.qty > 0 ? '+' : ''}{item.qty} × {item.name}</Text>)}<View style={styles.actionRow}><PrimaryButton label="Ek Siparişi Onayla" onPress={() => onPending(false)} /><PrimaryButton label="İptal" secondary onPress={() => onPending(true)} /></View></View> : null}
    <View style={styles.actionRow}><PrimaryButton label={order.note ? 'Notu düzenle' : 'Sipariş notu'} secondary onPress={onNote} />{canEditItems ? <PrimaryButton label="Servis ekle" secondary onPress={onAdd} /> : null}{canEditItems ? <PrimaryButton label="Ödeme al" secondary onPress={onPayment} /> : null}{canEditItems ? <PrimaryButton label="Masa taşı" secondary onPress={onMove} /> : null}{paid > 0 ? <PrimaryButton label="Son ödemeyi geri al" secondary onPress={onUndoPayment} /> : null}{order.status === 'paid' ? <PrimaryButton label="Masayı kapat" onPress={onClose} /> : null}</View>
    <StatusPicker value={order.status} onChange={onStatus} />
  </Card>;
}

function TableGrid({ tables, orders, groups, mergeMode, selectedTables, onToggleMerge, onSelect, onOpen, onSplit, onMerge }: { tables: string[]; orders: Order[]; groups: TableGroup[]; mergeMode: boolean; selectedTables: string[]; onToggleMerge: () => void; onSelect: (table: string) => void; onOpen: (table: string, order?: Order) => void; onSplit: (id: string) => void; onMerge: () => void }) {
  return <Card style={styles.tableCard}><View style={styles.tableHeader}><View><Text style={styles.sectionTitle}>Masa görünümü</Text><Text style={styles.muted}>Boş masaya servis ekleyin, dolu masayı açın veya taşıyın.</Text></View><PrimaryButton label={mergeMode ? 'Birleştir' : 'Masa birleştir'} secondary onPress={mergeMode ? onMerge : onToggleMerge} disabled={mergeMode && selectedTables.length < 2} /></View><View style={styles.tableGrid}>{tables.map((table) => { const order = orders.find((row) => row.table_no === table && !['cancelled', 'completed', 'paid'].includes(row.status)); const selected = selectedTables.includes(table); const group = groups.find((row) => row.member_tables.includes(table)); return <Pressable key={table} onPress={() => mergeMode ? onSelect(table) : onOpen(table, order)} style={[styles.tableTile, order && styles.tableBusy, selected && styles.tableSelected]}><Text style={styles.tableNumber}>Masa {table}</Text><Text style={styles.tableState}>{order ? `${currency(order.total)} · ${order.status === 'new' ? 'Yeni' : 'Açık'}` : 'Boş'}</Text>{group ? <Text style={styles.groupLabel}>Grup: {group.master_table_no}</Text> : null}</Pressable>; })}</View>{groups.length ? <View style={styles.groups}><Text style={styles.muted}>Birleşik masalar</Text>{groups.map((group) => <View key={group.id} style={styles.groupRow}><Text style={styles.groupText}>{group.member_tables.join(' + ')}</Text><Pressable onPress={() => onSplit(group.id)}><Text style={styles.actionText}>Ayır</Text></Pressable></View>)}</View> : null}</Card>;
}

function ItemRow({ item, canEdit, onAction }: { item: OrderItem; canEdit: boolean; onAction: (action: 'inc' | 'dec' | 'delete' | 'flag', flag?: 'ikram' | 'iptal' | 'zayi' | null) => void }) {
  return <View style={styles.itemRow}><View style={styles.itemCopy}><Text style={styles.itemName}>{item.qty} × {item.name}</Text>{item.flag ? <Text style={styles.flag}>{item.flag.toUpperCase()}</Text> : null}</View>{canEdit ? <View style={styles.itemActions}><Pressable onPress={() => onAction('dec')} style={styles.smallButton}><Text>−</Text></Pressable><Pressable onPress={() => onAction('inc')} style={styles.smallButton}><Text>+</Text></Pressable><Pressable onPress={() => onAction('delete')} style={[styles.smallButton, styles.dangerButton]}><Text>Sil</Text></Pressable>{itemFlags.map((flag) => <Pressable key={flag.value} onPress={() => onAction('flag', item.flag === flag.value ? null : flag.value)}><Text style={styles.actionText}>{flag.label}</Text></Pressable>)}</View> : null}</View>;
}

function updateItems(items: OrderItem[], itemId: string, action: 'inc' | 'dec' | 'delete' | 'flag', flag?: 'ikram' | 'iptal' | 'zayi' | null) {
  const next = items.map((item) => ({ ...item }));
  const index = next.findIndex((item) => item.id === itemId);
  if (index < 0) return next;
  if (action === 'inc') next[index].qty += 1;
  if (action === 'dec') {
    if (next[index].qty > 1) next[index].qty -= 1;
    else next.splice(index, 1);
  }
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
  tableCard: { gap: 12 },
  tableHeader: { alignItems: 'flex-start', flexDirection: 'row', gap: 10, justifyContent: 'space-between' },
  sectionTitle: { color: Colors.text, fontSize: 16, fontWeight: '900' },
  tableGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tableTile: { backgroundColor: Colors.surfaceMuted, borderColor: Colors.border, borderRadius: 9, borderWidth: 1, flexBasis: '30%', flexGrow: 1, gap: 4, minHeight: 68, padding: 9 },
  tableBusy: { backgroundColor: '#fff5db', borderColor: `${Colors.warning}88` },
  tableSelected: { backgroundColor: `${Colors.primary}18`, borderColor: Colors.primary, borderWidth: 2 },
  tableNumber: { color: Colors.text, fontSize: 13, fontWeight: '900' },
  tableState: { color: Colors.textMuted, fontSize: 10, fontWeight: '700' },
  groupLabel: { color: Colors.primary, fontSize: 10, fontWeight: '800' },
  groups: { borderTopColor: Colors.border, borderTopWidth: 1, gap: 7, paddingTop: 9 },
  groupRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  groupText: { color: Colors.text, fontSize: 12, fontWeight: '800' },
  undoCard: { alignItems: 'center', backgroundColor: '#fff7df', flexDirection: 'row', justifyContent: 'space-between' },
  undoText: { color: Colors.warning, flex: 1, fontSize: 12, fontWeight: '800' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  chip: { backgroundColor: Colors.surface, borderColor: Colors.border, borderRadius: 8, borderWidth: 1, paddingHorizontal: 11, paddingVertical: 8 },
  activeChip: { backgroundColor: Colors.primary, borderColor: Colors.primary },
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
  dangerButton: { backgroundColor: '#d4092418' },
  actionText: { color: Colors.primary, fontSize: 10, fontWeight: '800', paddingHorizontal: 2, paddingVertical: 6 },
  pending: { backgroundColor: '#2e9e5214', borderColor: '#2e9e5255', borderRadius: 10, borderWidth: 1, gap: 6, padding: 10 },
  pendingTitle: { color: Colors.success, fontSize: 12, fontWeight: '900' },
  pendingItem: { color: Colors.text, fontSize: 13, fontWeight: '700' },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  modalBackdrop: { backgroundColor: '#00000066', flex: 1, justifyContent: 'flex-end' },
  modal: { backgroundColor: Colors.surface, borderTopLeftRadius: 16, borderTopRightRadius: 16, gap: Spacing.md, padding: Spacing.md, paddingBottom: 28 },
  modalTitle: { color: Colors.text, fontSize: 20, fontWeight: '900' },
  modalActions: { flexDirection: 'row', gap: 10 },
});
